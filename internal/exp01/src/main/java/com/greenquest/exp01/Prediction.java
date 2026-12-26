package com.greenquest.exp01;

import org.json.JSONException;
import org.json.JSONObject;

final class Prediction {
    static final String SCHEMA = "gquest.difficulty.v1-draft";
    static final String MODEL = "exp01-rf-research-v1";

    enum Example {
        COMMUTE("car-free-commute", "Green Commute", 30, false),
        TRANSIT("public-transport-day", "Public Transport Day", 20, true),
        MEAL("plant-based-meal", "Plant-Based Meal", 15, false),
        WASTE("zero-food-waste", "Zero Food Waste", 25, true),
        ENERGY("energy-saver", "Energy Saver", 10, true),
        DEVICE("device-longevity", "Device Longevity", 15, false);

        final String id, title;
        final int minutes;
        final boolean habit;

        Example(String id, String title, int minutes, boolean habit) {
            this.id = id;
            this.title = title;
            this.minutes = minutes;
            this.habit = habit;
        }

        @Override public String toString() { return title; }

        String body() throws JSONException {
            return new JSONObject().put("version", SCHEMA).put("challenge_id", id)
                .put("available_minutes_day", answered(minutes))
                .put("corresponding_habit", answered(habit)).toString();
        }

        private JSONObject answered(Object value) throws JSONException {
            return new JSONObject().put("state", "answered").put("value", value);
        }
    }

    final double easy, medium, hard;

    Prediction(Example selected, String json) throws JSONException {
        JSONObject row = new JSONObject(json);
        if (row.length() != 4 || !selected.id.equals(row.get("challenge_id"))
                || !SCHEMA.equals(row.get("schema_version")) || !MODEL.equals(row.get("model_version")))
            throw new JSONException("Unexpected prediction");
        JSONObject p = row.getJSONObject("probabilities");
        easy = probability(p, "Easy");
        medium = probability(p, "Medium");
        hard = probability(p, "Hard");
        if (p.length() != 3 || Math.abs(easy + medium + hard - 1) > 1e-6)
            throw new JSONException("Invalid distribution");
    }

    private static double probability(JSONObject p, String key) throws JSONException {
        Object value = p.get(key);
        if (!(value instanceof Number)) throw new JSONException("Expected number");
        double n = ((Number) value).doubleValue();
        if (!(n >= 0 && n <= 1)) throw new JSONException("Invalid probability");
        return n;
    }

    String label() {
        return easy >= medium && easy >= hard ? "Easy" : medium >= hard ? "Medium" : "Hard";
    }
}
