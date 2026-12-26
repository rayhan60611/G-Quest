package com.greenquest.exp01;

import android.app.Activity;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.text.InputFilter;
import android.text.InputType;
import android.view.*;
import android.view.inputmethod.EditorInfo;
import android.widget.*;
import java.util.Locale;

public final class Presenter extends Activity {
    private static final int NIGHT = 0xff12142e, CARD = 0xff23264d, VIOLET = 0xff795bf3,
        CYAN = 0xff67d4f6, GOLD = 0xffffd46b, WHITE = 0xffffffff, TINT = 0xffede9fe;
    private LinearLayout panel;
    private Spinner choice;
    private EditText token;
    private Button predict;
    private TextView details, result;
    private Session session;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(NIGHT);
        scroll.setFitsSystemWindows(true);
        panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setPadding(dp(22), dp(24), dp(22), dp(24));
        scroll.addView(panel);
        setContentView(scroll);

        text("GREENQUEST   /   ACADEMIC", 13, CYAN).setLetterSpacing(.1f);
        text("Perceived difficulty", 28, WHITE).setTypeface(Typeface.DEFAULT_BOLD);
        text("Choose a fictional seven-day challenge. Only the selected example is sent to the cloud.", 16, TINT);
        text("Fictional example", 14, GOLD);
        choice = new Spinner(this, Spinner.MODE_DROPDOWN);
        ArrayAdapter<Prediction.Example> adapter = new ArrayAdapter<>(this,
            android.R.layout.simple_spinner_item, Prediction.Example.values());
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        choice.setAdapter(adapter);
        add(choice);
        details = text("", 16, WHITE);
        text("Presenter token", 14, GOLD);
        token = new EditText(this);
        token.setHint("Enter private token");
        token.setSingleLine(true);
        token.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD
            | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        token.setImeOptions(EditorInfo.IME_ACTION_DONE | EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING);
        token.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        token.setSaveEnabled(false);
        token.setFilters(new InputFilter[]{new InputFilter.LengthFilter(512)});
        add(token);
        predict = button("Request prediction", VIOLET);
        result = text("", 18, WHITE);
        result.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        result.setBackground(round(CARD));
        result.setPadding(dp(16), dp(16), dp(16), dp(16));
        text("Random Forest  ·  " + Prediction.MODEL, 13, TINT);
        button("End session", CARD).setOnClickListener(v -> {
            clear();
            finishAndRemoveTask();
        });

        session = new Session(Session.client(), this::runOnUiThread, this::show);
        choice.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            public void onNothingSelected(AdapterView<?> parent) {}
            public void onItemSelected(AdapterView<?> parent, View view, int position, long id) {
                Prediction.Example item = selected();
                details.setText(item.minutes + " min/day    ·    Existing habit: " + (item.habit ? "Yes" : "No"));
                resetResult();
            }
        });
        predict.setOnClickListener(v -> {
            if (!hasWindowFocus() || !predict.isEnabled()) return;
            if (session.request(selected(), token.getText().toString())) {
                busy(true);
                result.setText("Waiting for the cloud model…");
            } else {
                result.setText("Enter a valid presenter token.");
            }
        });
    }

    private Prediction.Example selected() { return (Prediction.Example) choice.getSelectedItem(); }

    private void busy(boolean loading) {
        choice.setEnabled(!loading);
        predict.setEnabled(!loading);
        token.setEnabled(!loading);
        predict.setAlpha(loading ? .5f : 1f);
    }

    private void show(Prediction p) {
        busy(false);
        result.setText(p == null ? "Prediction unavailable. Check your token and connection."
            : String.format(Locale.US, "Predicted difficulty: %s\n\nEasy      %.4f\nMedium  %.4f\nHard      %.4f",
                p.label(), p.easy, p.medium, p.hard));
    }

    private void resetResult() { result.setText("Easy   —      Medium   —      Hard   —"); }

    private void clear() {
        session.end();
        token.getText().clear();
        busy(false);
        resetResult();
    }

    @Override protected void onResume() { super.onResume(); session.resume(); }
    @Override protected void onPause() { clear(); super.onPause(); }

    private int dp(int n) { return Math.round(n * getResources().getDisplayMetrics().density); }

    private void add(View view) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, -2);
        params.topMargin = dp(12);
        view.setMinimumHeight(dp(48));
        panel.addView(view, params);
    }

    private TextView text(String value, int size, int color) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextSize(size);
        view.setTextColor(color);
        add(view);
        view.setMinimumHeight(0);
        return view;
    }

    private GradientDrawable round(int color) {
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(color);
        bg.setCornerRadius(dp(16));
        return bg;
    }

    private Button button(String label, int color) {
        Button button = new Button(this);
        button.setText(label);
        button.setAllCaps(false);
        button.setBackground(round(color));
        add(button);
        return button;
    }
}
