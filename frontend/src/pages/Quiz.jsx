import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, Check } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import { createRoutine, getQuizConfig } from "@/api";
import PageContainer from "@/components/PageContainer";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

const PROGRESS_KEY = "gleam:quiz-progress";

const DEFAULT_ANSWERS = {
  skin_type: null,
  sensitivity: null,
  concerns: [],
  budget: null,
  routine_size: null,
};

function loadSavedProgress() {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;

    const stepIndex =
      Number.isInteger(parsed.stepIndex) && parsed.stepIndex >= 0 ? parsed.stepIndex : 0;

    const rawAnswers =
      parsed.answers && typeof parsed.answers === "object" && !Array.isArray(parsed.answers)
        ? parsed.answers
        : {};
    const answers = {
      ...DEFAULT_ANSWERS,
      ...rawAnswers,
      concerns: Array.isArray(rawAnswers.concerns) ? rawAnswers.concerns : [],
    };

    return { stepIndex, answers };
  } catch {
    return null;
  }
}

function OptionButton({ selected, label, detail, onClick, disabled }) {
  return (
    <motion.button
      whileTap={{ scale: 0.98 }}
      disabled={disabled}
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        "flex w-full flex-col items-start gap-0.5 rounded-2xl border border-border bg-card px-5 py-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-70",
        selected ? "border-primary bg-secondary" : "hover:border-primary/50"
      )}
    >
      <span className="flex w-full items-center justify-between gap-2">
        <span className="text-base font-semibold">{label}</span>
        {selected && (
          <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }}>
            <Check className="h-4 w-4 text-primary" />
          </motion.span>
        )}
      </span>
      {detail && <span className="text-sm text-muted-foreground">{detail}</span>}
    </motion.button>
  );
}

export default function Quiz() {
  const navigate = useNavigate();
  const [steps, setSteps] = useState(null);
  const [configError, setConfigError] = useState(null);

  const saved = useMemo(loadSavedProgress, []);
  const [stepIndex, setStepIndex] = useState(saved?.stepIndex ?? 0);
  const [answers, setAnswers] = useState(saved?.answers ?? DEFAULT_ANSWERS);
  const [advancing, setAdvancing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [direction, setDirection] = useState(1);

  const mountedRef = useRef(true);
  const advanceTimeoutRef = useRef(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (advanceTimeoutRef.current) {
        clearTimeout(advanceTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    getQuizConfig()
      .then((data) => {
        if (!mountedRef.current) return;
        setSteps(data);
        setStepIndex((i) => Math.min(Math.max(i, 0), data.length - 1));
        const concernsStep = data.find((s) => s.id === "concerns");
        if (concernsStep) {
          const validConcernIds = new Set(concernsStep.options.map((opt) => opt.value));
          setAnswers((prev) => ({
            ...prev,
            concerns: prev.concerns.filter((id) => validConcernIds.has(id)),
          }));
        }
      })
      .catch((err) => {
        if (!mountedRef.current) return;
        setConfigError(err.message);
      });
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(PROGRESS_KEY, JSON.stringify({ stepIndex, answers }));
    } catch {
      // Best-effort persistence only; ignore storage failures.
    }
  }, [stepIndex, answers]);

  if (configError) {
    return (
      <PageContainer className="py-24 text-center text-muted-foreground">
        <p>Couldn't load the quiz ({configError}).</p>
        <Button variant="ghost" className="mt-4" onClick={() => window.location.reload()}>
          Retry
        </Button>
      </PageContainer>
    );
  }

  if (!steps) {
    return <PageContainer className="py-24 text-center text-muted-foreground">Loading quiz&hellip;</PageContainer>;
  }

  const step = steps[stepIndex];
  const progressPct = ((stepIndex + 1) / steps.length) * 100;

  async function finish(finalAnswers) {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const routine = await createRoutine(finalAnswers);
      try {
        localStorage.removeItem(PROGRESS_KEY);
      } catch {
        // Best-effort cleanup only; ignore storage failures.
      }
      if (!mountedRef.current) return;
      navigate(`/r/${routine.slug}`);
    } catch (err) {
      if (!mountedRef.current) return;
      setSubmitError(err.message);
      setSubmitting(false);
    }
  }

  function advance(nextAnswers) {
    if (stepIndex < steps.length - 1) {
      setDirection(1);
      setStepIndex(stepIndex + 1);
    } else {
      finish(nextAnswers);
    }
  }

  function selectSingle(value) {
    const next = { ...answers, [step.id]: value };
    setAnswers(next);
    setAdvancing(true);
    advanceTimeoutRef.current = setTimeout(() => {
      advanceTimeoutRef.current = null;
      setAdvancing(false);
      advance(next);
    }, 220);
  }

  function toggleMulti(value) {
    const current = answers.concerns;
    const next = current.includes(value)
      ? current.filter((v) => v !== value)
      : current.length < step.max
      ? [...current, value]
      : current;
    setAnswers({ ...answers, concerns: next });
  }

  function goBack() {
    setDirection(-1);
    setStepIndex(stepIndex - 1);
  }

  return (
    <PageContainer className="py-10 sm:py-14">
      <Progress value={progressPct} className="mb-3" />
      <div className="mb-8 flex items-center justify-between text-xs tracking-wide text-muted-foreground">
        <span>
          {String(stepIndex + 1).padStart(2, "0")} / {String(steps.length).padStart(2, "0")}
        </span>
        {stepIndex > 0 && (
          <button
            onClick={goBack}
            disabled={submitting || advancing}
            className="flex items-center gap-1 rounded-md hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-40"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </button>
        )}
      </div>

      <AnimatePresence mode="wait" custom={direction}>
        <motion.div
          key={step.id}
          custom={direction}
          initial={{ opacity: 0, x: direction * 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: direction * -24 }}
          transition={{ duration: 0.25, ease: "easeOut" }}
        >
          <h1 className="font-serif-display text-2xl leading-snug sm:text-3xl">{step.question}</h1>
          <p className="mt-2 mb-8 text-muted-foreground">{step.hint}</p>

          <div className="flex flex-col gap-2.5">
            {step.options.map((opt) => {
              const selected =
                step.type === "multi"
                  ? answers.concerns.includes(opt.value)
                  : answers[step.id] === opt.value;
              return (
                <OptionButton
                  key={opt.value}
                  label={opt.label}
                  detail={opt.detail}
                  selected={selected}
                  disabled={advancing || submitting}
                  onClick={() =>
                    step.type === "multi" ? toggleMulti(opt.value) : selectSingle(opt.value)
                  }
                />
              );
            })}
          </div>
        </motion.div>
      </AnimatePresence>

      {submitError && (
        <p role="alert" className="mt-4 text-sm text-destructive">Couldn't save your routine ({submitError}).</p>
      )}

      {step.type === "multi" && (
        <div className="mt-8 flex justify-end">
          <Button
            size="lg"
            disabled={answers.concerns.length === 0 || submitting}
            onClick={() => advance(answers)}
          >
            {submitting ? "Building your routine…" : `Continue (${answers.concerns.length}/${step.max})`}
          </Button>
        </div>
      )}
    </PageContainer>
  );
}
