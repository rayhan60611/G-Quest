import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { BackHandler, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from "react-native";
import { useFocusEffect, usePreventRemove } from "expo-router";
import { ArrowRight, Bus, CheckCheck, ChevronLeft, ClipboardList, Compass, Heart, Laptop, Leaf, ShieldCheck, Utensils, Zap } from "lucide-react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { AssessmentQuestions, AssessmentReview } from "./AssessmentQuestions";
import { advance, back, confirmationPage, edit, reviewPage, sections, startSession, type Session } from "@/lib/assessmentSession";
import type { StoredAssessment } from "@/lib/questionnaireStorage";
import type { Field, LifestyleQuestionnaireV2 } from "@/lib/questionnaireV2";

import { confirmations, relevantConfirmations } from "@/lib/carbonContext";

const icons = [Heart, Bus, Zap, Utensils, Laptop, Compass];
const prompts = {
  skip: ["Leave questions unanswered?", "Some main questions are still open. You can answer them or mark the remaining ones as skipped.", "Skip unanswered questions", "Return and answer"],
  empty: ["Continue without details?", "With no usable answers, personalized recommendations may be limited.", "Continue without details", "Review answers"],
  exit: ["Leave assessment?", "Your current changes have not been saved.", "Discard changes", "Continue assessment"],
};

type Props = {
  initial: StoredAssessment;
  onExit: () => void;
  onHome: () => void;
  onConfirm: (answers: LifestyleQuestionnaireV2) => Promise<void>;
};

function Primary({ label, press }: { label: string; press: () => void }) {
  return (
    <Button accessibilityLabel={label} onPress={press}
      className="h-auto min-h-14 rounded-2xl bg-nova-night px-5 py-4 active:bg-nova-card sm:h-auto">
      <Text className="shrink text-center text-base font-bold text-white">{label}</Text>
      <ArrowRight color="#C4B5FD" size={20} />
    </Button>
  );
}

export function LifestyleAssessmentFlowV2({ initial, onExit, onHome, onConfirm }: Props) {
  const [s, set] = useState<Session>(() => {
    const draft = startSession();
    if (initial.kind === "v2") {
      return { ...draft, q: initial.answers, page: reviewPage, visited: sections.length };
    }
    if (initial.kind === "legacy") return { ...draft, q: initial.draft, imported: true };
    if (initial.kind === "malformed") {
      return { ...draft, q: initial.recovered ?? draft.q, importIssues: true };
    }
    return draft;
  });
  const context = s.q.carbonContext ?? [];
  const options = relevantConfirmations(s.q);
  const pending = useRef(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [prompt, ask] = useState<keyof typeof prompts | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [target, setTarget] = useState<Field | null>(null);
  const exitAction = useRef(onExit);
  const editing = s.mode.kind === "section";
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const positions = useRef<Partial<Record<Field, number>>>({});
  const focused = useRef<Field | null>(null);
  const { page } = s;
  const intro = page === 0;
  const review = page === reviewPage;
  const done = page === confirmationPage;
  const section = sections[page - 1];
  const Icon = intro ? Leaf : review ? ClipboardList : done ? CheckCheck : icons[page - 1];

  function reveal(field: Field) {
    const y = positions.current[field];
    if (y !== undefined) scroll.current?.scrollTo({ y: Math.max(0, y - 12) });
  }

  useEffect(() => {
    focused.current = null;
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [page]);

  useEffect(() => {
    if (!target) return;
    const frame = requestAnimationFrame(() => {
      reveal(target);
      setTarget(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [target]);

  useEffect(() => {
    const listener = Keyboard.addListener("keyboardDidShow", () => {
      if (focused.current) reveal(focused.current);
    });
    return () => listener.remove();
  }, []);

  const leave = useCallback((action: () => void) => {
    exitAction.current = action;
    if (s.dirty) ask("exit");
    else setLeaving(true);
  }, [ask, s.dirty, setLeaving]);

  function previous() {
    if (pending.current) return;
    Keyboard.dismiss();
    if (intro) leave(onExit);
    else set(back(s));
  }

  const disablePrevention = usePreventRemove(!leaving && (!intro || s.dirty), ({ repeat }) => {
    if (intro) leave(repeat);
    else previous();
  });

  useEffect(() => {
    if (leaving) {
      disablePrevention();
      exitAction.current();
    }
  }, [leaving, disablePrevention]);

  const handleBack = useRef(previous);
  useLayoutEffect(() => {
    handleBack.current = previous;
  });
  useFocusEffect(useCallback(() => {
    const listener = BackHandler.addEventListener("hardwareBackPress", () => {
      handleBack.current();
      return true;
    });
    return () => listener.remove();
  }, []));

  async function proceed(choice?: "skip" | "empty") {
    if (pending.current) return;
    Keyboard.dismiss();
    const result = advance(s, choice);
    if (result.prompt) return ask(result.prompt);
    if (result.submission) {
      pending.current = true;
      setSaving(true);
      setFailed(false);
      try {
        await onConfirm(result.submission);
        set({ ...result.session, dirty: false });
      } catch {
        setFailed(true);
        requestAnimationFrame(() => scroll.current?.scrollToEnd());
      } finally {
        pending.current = false;
        setSaving(false);
      }
      return;
    }
    if (result.target) setTarget(result.target);
    set(result.session);
  }

  if (saving) {
    return <View className="flex-1 items-center justify-center">
      <Text accessibilityLiveRegion="polite" className="font-bold text-nova-night">Saving assessment…</Text>
    </View>;
  }

  const title = intro ? "Let’s personalize your GreenQuest journey" : review ? "Review Your Answers" :
    done ? "Assessment Saved" : section[1];
  const description = intro ? "Tell us about your everyday habits to help us suggest challenges that fit your lifestyle." :
    review ? "Check your answers and edit any section before confirming." :
    done ? "Your answers are saved on this device. You can update them from your profile." : section[2];

  return (
    <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        contentContainerClassName="mx-auto w-full max-w-xl gap-4 px-5 pb-10 pt-2">
        <View className="flex-row items-center justify-between gap-2">
          <Pressable onPress={previous} accessibilityRole="button"
            accessibilityLabel={intro ? "Exit assessment" : editing ? "Cancel edit" : "Back"}
            className="min-h-12 flex-row items-center active:opacity-60">
            <ChevronLeft size={20} color="#12142E" />
            <Text className="font-semibold text-nova-night">{intro ? "Exit" : editing ? "Cancel" : "Back"}</Text>
          </Pressable>
          <Text className="shrink text-right text-sm font-bold text-violet-900">GreenQuest</Text>
        </View>

        {section && !editing && (
          <View accessibilityRole="progressbar" accessible accessibilityLabel="Assessment progress"
            accessibilityValue={{ min: 0, max: sections.length, now: page }} className="gap-2">
            <Text className="font-bold text-violet-900">Step {page} of {sections.length}</Text>
            <View className="flex-row gap-1.5">
              {sections.map(([key], i) => <View key={key} className={i < page ?
                "h-2 flex-1 rounded-full bg-nova-violet" : "h-2 flex-1 rounded-full bg-violet-200"} />)}
            </View>
          </View>
        )}

        <View className="gap-3 py-2">
          <View className="size-14 items-center justify-center rounded-2xl bg-nova-tint">
            <Icon size={28} color="#5535BA" />
          </View>
          {review && <Text className="font-semibold text-violet-900">{s.visited} of {sections.length} sections visited</Text>}
          <Text accessibilityRole="header" className="text-3xl font-extrabold tracking-tight text-nova-night">{title}</Text>
          <Text className="text-base leading-6 text-nova-muted">{description}</Text>
        </View>

        {intro && <>
          <View className="gap-4 rounded-3xl bg-nova-night p-5">
            <Text className="text-lg font-bold text-white">Six short sections</Text>
            <Text className="leading-6 text-white">Explore your habits, choose challenges and share travel and electricity details for a partial carbon footprint estimate.</Text>
            <Text className="leading-6 text-violet-100">You can skip questions or choose “I don’t know”.</Text>
          </View>
          <View className="flex-row gap-3 rounded-2xl bg-white p-4">
            <ShieldCheck color="#5535BA" />
            <Text className="flex-1 text-nova-muted">Your answers stay on this device. Confirm at the end to save them. Unsaved changes are lost if you leave.</Text>
          </View>
          {s.imported && <Text className="text-nova-muted">Compatible answers from your previous assessment are prefilled. Your saved record stays unchanged.
          </Text>}
          {s.importIssues && <Text accessibilityRole="alert" className="text-red-900">
            Some saved answers could not be read. Review the available details before saving.
            Your original record will be kept separately.
          </Text>}
        </>}

        {editing && <Text className="text-sm text-nova-muted">
          Save Changes returns to review. Confirm there to save the full assessment on this device.
        </Text>}
        {section && <AssessmentQuestions session={s} change={set}
          position={(field, y) => { positions.current[field] = y; }}
          focus={field => { focused.current = field; reveal(field); }} />}
        {review && <AssessmentReview session={s} onEdit={page => {
          set(edit(s, page));
        }} />}
        {review && options.length > 0 && (
          <View className="gap-2 rounded-2xl bg-nova-tint p-4">
            <Text className="font-bold text-nova-night">Optional carbon details</Text>
            <Text>Check only what you can confirm. We leave uncertain activities out of your estimate.</Text>
            {options.map(key => {
              const checked = context.includes(key);
              return <Pressable key={key} accessibilityRole="checkbox" accessibilityState={{ checked }}
                className="min-h-12 flex-row items-center gap-3 rounded-xl bg-white p-3"
                onPress={() => set({ ...s, dirty: true, q: { ...s.q,
                  carbonContext: checked ? context.filter(k => k !== key) : [...context, key],
                } })}>
                <Text className="text-xl text-nova-night">{checked ? "☑" : "☐"}</Text>
                <Text className="flex-1 text-nova-night">{confirmations[key]}</Text>
              </Pressable>;
            })}
          </View>
        )}
        {review && <Text className="text-nova-muted">Confirm to save your answers on this device.</Text>}
        {review && failed && <Text accessibilityRole="alert" className="font-bold text-red-900">
          Your changes could not be saved. Your draft is still here. Please try again.
        </Text>}
        <Primary label={intro ? (s.dirty ? "Resume Assessment" : "Start Assessment") :
          done ? "Edit Answers" : review ? (failed ? "Retry save" : "Confirm and Save Assessment") : editing ? "Save Changes" :
          page === sections.length ? "Review Answers" : "Continue"} press={() => proceed()} />
        {(review || done) && (
          <Button variant="ghost" className="h-auto min-h-12 sm:h-auto" onPress={() => leave(done ? onHome : onExit)}>
            <Text className="shrink text-center font-semibold text-violet-900">{done ? "Go to Home" : "Exit assessment"}</Text>
          </Button>
        )}
      </ScrollView>

      {prompt && <Modal transparent animationType="fade" onRequestClose={() => ask(null)}>
        <View className="flex-1 justify-center bg-nova-night/60 p-5">
          <ScrollView style={{ flexGrow: 0 }} className="rounded-3xl bg-white" contentContainerClassName="gap-4 p-5">
            <Text accessibilityRole="header" className="text-xl font-bold text-nova-night">{prompts[prompt][0]}</Text>
            <Text className="text-nova-muted">{prompts[prompt][1]}</Text>
            <Primary label={prompts[prompt][2]} press={() => {
              ask(null);
              if (prompt === "exit") setLeaving(true);
              else proceed(prompt);
            }} />
            <Button variant="ghost" className="h-auto min-h-12 sm:h-auto" onPress={() => ask(null)}>
              <Text className="shrink text-center font-bold text-violet-900">{prompts[prompt][3]}</Text>
            </Button>
          </ScrollView>
        </View>
      </Modal>}
    </KeyboardAvoidingView>
  );
}
