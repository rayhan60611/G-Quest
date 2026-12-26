package com.greenquest.exp01;

import static org.junit.Assert.*;
import static com.greenquest.exp01.Prediction.Example.*;
import java.io.IOException;
import java.net.SocketTimeoutException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.UUID;
import okhttp3.*;
import okio.Buffer;
import okio.Timeout;
import org.json.JSONObject;
import org.junit.Test;

public class SessionTest {
    private static class Fake implements Call {
        private final Request request;
        Callback callback;
        boolean cancelled;
        Fake(Request request) { this.request = request; }
        public Request request() { return request; }
        public void enqueue(Callback cb) { callback = cb; }
        public void cancel() { cancelled = true; }
        public boolean isCanceled() { return cancelled; }
        public boolean isExecuted() { return callback != null; }
        public Timeout timeout() { return Timeout.NONE; }
        public Response execute() { throw new AssertionError(); }
        public Call clone() { throw new AssertionError(); }
        void reply(int status, String body) throws IOException {
            callback.onResponse(this, new Response.Builder().request(request).protocol(Protocol.HTTP_1_1)
                .code(status).message("mock").body(ResponseBody.create(body, MediaType.get("application/json")))
                .build());
        }
    }

    private final String token = UUID.randomUUID().toString();
    private final ArrayList<Fake> calls = new ArrayList<>();
    private final ArrayList<Prediction> results = new ArrayList<>();
    private final Session session = new Session(r -> {
        Fake call = new Fake(r);
        calls.add(call);
        return call;
    }, Runnable::run, results::add);

    private String response(Prediction.Example item) throws org.json.JSONException {
        return new JSONObject().put("challenge_id", item.id).put("schema_version", Prediction.SCHEMA)
            .put("model_version", Prediction.MODEL).put("probabilities",
                new JSONObject().put("Easy", .2).put("Medium", .5).put("Hard", .3)).toString();
    }

    @Test public void fixedFixturesAndSingleBodies() throws Exception {
        String source = new String(Files.readAllBytes(Path.of("../../ml/experiments/exp01/demo.py")), java.nio.charset.StandardCharsets.UTF_8);
        assertEquals(6, values().length);
        session.resume();
        for (Prediction.Example item : values()) {
            assertTrue(source.contains("\"" + item.id + "\": (\"" + item.title + "\", " + item.minutes
                + ", " + (item.habit ? "True" : "False") + ")"));
            assertTrue(session.request(item, token));
            Fake call = calls.get(item.ordinal());
            Request r = call.request();
            assertEquals("https://greenquest-exp01-academic.onrender.com/api/recommendations", r.url().toString());
            assertEquals("POST", r.method());
            assertTrue(("Bearer " + token).equals(r.header("Authorization")));
            Buffer buf = new Buffer();
            r.body().writeTo(buf);
            JSONObject json = new JSONObject(buf.readUtf8());
            assertEquals(4, json.length());
            assertEquals(item.id, json.get("challenge_id"));
            assertEquals("gquest.difficulty.v1-draft", json.get("version"));
            for (String key : new String[]{"available_minutes_day", "corresponding_habit"}) {
                JSONObject answer = json.getJSONObject(key);
                assertEquals(2, answer.length());
                assertEquals("answered", answer.get("state"));
                assertEquals(key.startsWith("available") ? (Object)item.minutes : item.habit, answer.get("value"));
            }
            call.reply(200, response(item));
            assertEquals("Medium", results.get(item.ordinal()).label());
        }
        assertEquals(6, calls.size());
    }

    @Test public void lifecycle() throws Exception {
        assertFalse(session.request(COMMUTE, token));
        session.resume();
        assertFalse(session.request(COMMUTE, ""));
        assertTrue(calls.isEmpty());
        assertTrue(session.request(COMMUTE, token));
        assertFalse(session.request(ENERGY, token));
        session.end();
        assertTrue(calls.get(0).cancelled);
        assertFalse(session.request(ENERGY, token));
        session.resume();
        assertTrue(session.request(ENERGY, token));
        calls.get(0).reply(200, response(COMMUTE));
        assertTrue(results.isEmpty());
        calls.get(1).callback.onFailure(calls.get(1), new SocketTimeoutException());
        assertEquals(1, results.size());
        assertNull(results.get(0));
        assertEquals(2, calls.size());
    }

    @Test public void rejectRedirectsAndErrors() throws Exception {
        OkHttpClient client = Session.client();
        assertFalse(client.followRedirects());
        assertFalse(client.followSslRedirects());
        assertFalse(client.retryOnConnectionFailure());
        assertEquals(90000, client.callTimeoutMillis());
        session.resume();
        for (int code : new int[]{301,302,307,308,401,422,503}) {
            assertTrue(session.request(MEAL, token));
            calls.get(calls.size()-1).reply(code, response(MEAL));
        }
        String ok = response(MEAL);
        for (String bad : new String[]{"{}", "["+ok+"]", response(ENERGY),
                ok.replace(Prediction.MODEL,"other"), ok.replace(Prediction.SCHEMA,"other"),
                ok.replace("0.2","-1"), ok.replace("0.2","0.1"), ok.replace("0.2","\"0.2\""),
                ok.replace("Easy","unknown"), "x".repeat(4097)}) {
            assertTrue(session.request(MEAL, token));
            calls.get(calls.size()-1).reply(200, bad);
        }
        assertEquals(17, results.size());
        for (Prediction p : results) assertNull(p);
    }
}
