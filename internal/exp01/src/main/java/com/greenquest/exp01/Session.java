package com.greenquest.exp01;

import java.io.IOException;
import java.util.concurrent.Executor;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;
import okhttp3.*;
import org.json.JSONException;

/** State transitions run on the UI thread. Only the selected enum can supply a body. */
final class Session {
    static final String ENDPOINT = "https://greenquest-exp01-academic.onrender.com/api/recommendations";
    private final Call.Factory transport;
    private final Executor ui;
    private final Consumer<Prediction> finish;
    private Call active;
    private boolean foreground;

    static OkHttpClient client() {
        return new OkHttpClient.Builder()
            .followRedirects(false).followSslRedirects(false).retryOnConnectionFailure(false)
            .callTimeout(90, TimeUnit.SECONDS).readTimeout(90, TimeUnit.SECONDS)
            .addNetworkInterceptor(chain -> {
                Request request = chain.request();
                if (!ENDPOINT.equals(request.url().toString()) || !request.method().equals("POST"))
                    throw new IOException("Destination rejected");
                // Do not allow even a Retry-After: 0 follow-up or a redirect.
                Response response = chain.proceed(request);
                if (response.code() != 200) {
                    response.close();
                    throw new IOException("Prediction unavailable");
                }
                return response;
            }).build();
    }

    Session(Call.Factory transport, Executor ui, Consumer<Prediction> finish) {
        this.transport = transport;
        this.ui = ui;
        this.finish = finish;
    }

    void resume() { foreground = true; }

    void end() {
        foreground = false;
        Call pending = active;
        active = null;
        if (pending != null) pending.cancel();
    }

    boolean request(Prediction.Example example, String token) {
        if (!foreground || active != null) return false;
        if (!token.matches("[!-~]{32,512}")) return false;
        try {
            Request request = new Request.Builder().url(ENDPOINT)
                .header("Authorization", "Bearer " + token)
                .header("Cache-Control", "no-store")
                .post(RequestBody.create(example.body(), MediaType.get("application/json")))
                .build();
            active = transport.newCall(request);
            active.enqueue(new Callback() {
                public void onFailure(Call call, IOException error) { deliver(call, null); }

                public void onResponse(Call call, Response response) {
                    Prediction result = null;
                    try (Response r = response) {
                        ResponseBody body = r.body();
                        if (r.code() == 200 && r.priorResponse() == null && body != null
                                && ENDPOINT.equals(r.request().url().toString())
                                && !body.source().request(4097)) {
                            result = new Prediction(example, body.string());
                        }
                    } catch (IOException | JSONException | RuntimeException ignored) {
                        // Never surface remote data, headers or exception details.
                    }
                    deliver(call, result);
                }
            });
            return true;
        } catch (JSONException | RuntimeException ignored) {
            active = null;
            return false;
        }
    }

    private void deliver(Call call, Prediction result) {
        ui.execute(() -> {
            if (foreground && active == call) {
                active = null;
                finish.accept(result);
            }
        });
    }
}
