import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import {
  Clock,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Send,
  AlertTriangle,
  ArrowLeft,
} from "lucide-react";
import { apiRequest } from "../api";
import { useToast } from "../context/ToastContext";
import Badge from "../components/Badge";
import Modal from "../components/Modal";
import { formatCountdown } from "../utils/format";

const TakeAttemptPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { addToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attemptData, setAttemptData] = useState(null);
  const [answers, setAnswers] = useState({});
  const [savingId, setSavingId] = useState(null);
  const [lastSavedAt, setLastSavedAt] = useState(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [msLeft, setMsLeft] = useState(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [expiredFinalizing, setExpiredFinalizing] = useState(false);
  const finalizedRef = useRef(false);

  const loadAttempt = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await apiRequest(`/api/attempts/${id}/questions`);
      const data = res.data;
      setAttemptData(data);

      const initialAnswers = {};
      for (const q of data.questions || []) {
        if (q.savedAnswer?.selectedOption) {
          initialAnswers[q.questionId] = q.savedAnswer.selectedOption;
        }
      }
      setAnswers(initialAnswers);
      setMsLeft(new Date(data.deadline).getTime() - Date.now());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadAttempt();
  }, [loadAttempt]);

  // Live countdown synced to the server-generated deadline.
  useEffect(() => {
    if (!attemptData || attemptData.status !== "in_progress") return undefined;

    const deadlineMs = new Date(attemptData.deadline).getTime();
    const timer = setInterval(async () => {
      const remaining = deadlineMs - Date.now();
      setMsLeft(remaining);

      if (remaining <= 0 && !finalizedRef.current) {
        finalizedRef.current = true;
        clearInterval(timer);
        setExpiredFinalizing(true);
        try {
          const res = await apiRequest(`/api/attempts/${id}/submit`, { method: "POST" });
          addToast("Time is up! Your attempt was finalized with on-time answers.", "info");
          navigate(`/results/${res.data.result.id}`, { replace: true });
        } catch {
          // If backend auto-expiry sweep already finalized it, reload status cleanly.
          try {
            const check = await apiRequest(`/api/attempts/${id}`);
            setAttemptData((prev) => ({ ...prev, status: check.data.status }));
          } catch {
            // ignore
          }
          setExpiredFinalizing(false);
        }
      }
    }, 500);

    return () => clearInterval(timer);
  }, [attemptData, id, navigate, addToast]);

  const handleSelectOption = async (questionId, option) => {
    if (!attemptData || attemptData.status !== "in_progress" || (msLeft !== null && msLeft <= 0)) {
      return;
    }

    const previous = answers[questionId];
    setAnswers((prev) => ({ ...prev, [questionId]: option }));
    setSavingId(questionId);

    try {
      const res = await apiRequest(`/api/attempts/${id}/answers`, {
        method: "PUT",
        body: { questionId, selectedOption: option },
      });
      setLastSavedAt(res.data.savedAt);
    } catch (err) {
      setAnswers((prev) => {
        const next = { ...prev };
        if (previous !== undefined) next[questionId] = previous;
        else delete next[questionId];
        return next;
      });
      addToast(err.message, "error");
      if (err.code === "ATTEMPT_ALREADY_FINALIZED" || err.code === "ATTEMPT_EXPIRED") {
        loadAttempt();
      }
    } finally {
      setSavingId(null);
    }
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    setConfirmOpen(false);
    finalizedRef.current = true;
    try {
      const res = await apiRequest(`/api/attempts/${id}/submit`, { method: "POST" });
      addToast(res.message, "success");
      navigate(`/results/${res.data.result.id}`, { replace: true });
    } catch (err) {
      addToast(err.message, "error");
      finalizedRef.current = false;
      loadAttempt();
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="loading-center">
        <div className="spinner" />
        <span>Loading quiz attempt...</span>
      </div>
    );
  }

  if (error || !attemptData) {
    return (
      <div className="card">
        <div className="card-body">
          <div className="alert alert-error">{error || "Attempt not found."}</div>
          <Link to="/quizzes" className="btn btn-secondary" style={{ marginTop: 14 }}>
            <ArrowLeft size={16} /> Back to Quizzes
          </Link>
        </div>
      </div>
    );
  }

  if (attemptData.status !== "in_progress") {
    return (
      <div className="card" style={{ maxWidth: 560, margin: "40px auto" }}>
        <div className="card-body" style={{ textAlign: "center", padding: "36px 24px" }}>
          <CheckCircle2 size={42} color="var(--success)" style={{ marginBottom: 12 }} />
          <h2 style={{ marginBottom: 8 }}>Attempt Finalized</h2>
          <p style={{ color: "var(--text-secondary)", marginBottom: 14 }}>
            This attempt has ended with status <Badge value={attemptData.status} />.
          </p>
          <div className="actions-row" style={{ justifyContent: "center" }}>
            <Link to="/results" className="btn btn-primary">
              View Results
            </Link>
            <Link to="/quizzes" className="btn btn-secondary">
              Back to Quizzes
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const questions = attemptData.questions || [];
  const currentQ = questions[currentIndex];
  const answeredCount = questions.filter((q) => answers[q.questionId]).length;
  const isDanger = msLeft !== null && msLeft <= 15000;
  const isWarning = msLeft !== null && msLeft > 15000 && msLeft <= 60000;

  return (
    <div>
      <div className="exam-bar">
        <div className="actions-row">
          <span className="badge badge-indigo">v{attemptData.versionNumber}</span>
          <span style={{ fontWeight: 600 }}>
            {answeredCount} of {questions.length} answered
          </span>
          {savingId ? (
            <span className="helper-text">Saving...</span>
          ) : lastSavedAt ? (
            <span className="helper-text" style={{ color: "var(--success)" }}>
              All changes saved
            </span>
          ) : null}
        </div>

        <div className="actions-row">
          <div className={`timer-pill ${isDanger ? "danger" : isWarning ? "warning" : ""}`}>
            <Clock size={16} />
            {msLeft !== null ? formatCountdown(msLeft) : "--:--"}
          </div>
          <button
            type="button"
            className="btn btn-primary"
            disabled={submitting || expiredFinalizing}
            onClick={() => setConfirmOpen(true)}
          >
            <Send size={15} />
            {submitting ? "Submitting..." : "Submit Quiz"}
          </button>
        </div>
      </div>

      {expiredFinalizing && (
        <div className="alert alert-warning" style={{ marginBottom: 16 }}>
          <AlertTriangle size={16} />
          <span>Time is up! Finalizing your attempt with saved on-time answers...</span>
        </div>
      )}

      <div className="exam-layout">
        <div className="card">
          <div className="card-header">
            <div className="actions-row">
              <strong>
                Question {currentIndex + 1} of {questions.length}
              </strong>
              <Badge value={currentQ?.difficulty} />
            </div>
            <span className="badge badge-slate">{currentQ?.marks} marks</span>
          </div>

          <div className="card-body">
            {currentQ && (
              <>
                <p style={{ fontSize: 16, fontWeight: 500, marginBottom: 18 }}>{currentQ.text}</p>
                <div className="form-stack" style={{ gap: 10 }}>
                  {currentQ.options.map((opt) => {
                    const selected = answers[currentQ.questionId] === opt;
                    return (
                      <button
                        type="button"
                        key={opt}
                        className={`option-item ${selected ? "selected" : ""}`}
                        disabled={expiredFinalizing || submitting}
                        onClick={() => handleSelectOption(currentQ.questionId, opt)}
                      >
                        <span className="option-radio" />
                        <span>{opt}</span>
                      </button>
                    );
                  })}
                </div>

                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    marginTop: 24,
                    paddingTop: 16,
                    borderTop: "1px solid var(--border)",
                  }}
                >
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={currentIndex === 0}
                    onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                  >
                    <ChevronLeft size={16} /> Previous
                  </button>
                  {currentIndex < questions.length - 1 ? (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}
                    >
                      Next <ChevronRight size={16} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-success"
                      disabled={submitting || expiredFinalizing}
                      onClick={() => setConfirmOpen(true)}
                    >
                      <Send size={15} /> Finish &amp; Submit
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3>Navigator</h3>
          </div>
          <div className="card-body">
            <div className="question-nav-grid">
              {questions.map((q, idx) => (
                <button
                  type="button"
                  key={q.questionId}
                  className={`q-pill ${answers[q.questionId] ? "answered" : ""} ${
                    idx === currentIndex ? "current" : ""
                  }`}
                  onClick={() => setCurrentIndex(idx)}
                >
                  {idx + 1}
                </button>
              ))}
            </div>
            <div className="helper-text" style={{ marginTop: 14 }}>
              Green pills are saved on the server. When the timer reaches 00:00, your attempt ends
              automatically.
            </div>
          </div>
        </div>
      </div>

      {confirmOpen && (
        <Modal
          title="Submit Quiz?"
          onClose={() => setConfirmOpen(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setConfirmOpen(false)}>
                Keep Working
              </button>
              <button type="button" className="btn btn-primary" onClick={handleSubmit}>
                Confirm Submit
              </button>
            </>
          }
        >
          <p style={{ color: "var(--text-secondary)" }}>
            You have answered <strong>{answeredCount}</strong> of{" "}
            <strong>{questions.length}</strong> questions.
            {answeredCount < questions.length
              ? ` ${questions.length - answeredCount} question(s) are unanswered.`
              : ""}
          </p>
          <p style={{ color: "var(--text-muted)", fontSize: 13, marginTop: 8 }}>
            Once submitted, your answers are locked and auto-graded immediately.
          </p>
        </Modal>
      )}
    </div>
  );
};

export default TakeAttemptPage;
