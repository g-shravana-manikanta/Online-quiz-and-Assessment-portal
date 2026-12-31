import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Save,
  Send,
  EyeOff,
  BarChart3,
  Download,
  History,
  Plus,
  Trash2,
  AlertCircle,
} from "lucide-react";
import { apiRequest, downloadCsv } from "../api";
import { useToast } from "../context/ToastContext";
import Badge from "../components/Badge";
import { formatDateTime, formatDuration, formatAttemptsLimit } from "../utils/format";

const QuizDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { addToast } = useToast();

  const [quiz, setQuiz] = useState(null);
  const [versions, setVersions] = useState([]);
  const [bankQuestions, setBankQuestions] = useState([]);
  const [tab, setTab] = useState("settings");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [settings, setSettings] = useState({
    title: "",
    description: "",
    durationMinutes: 15,
    passingPercentage: 40,
    maxAttempts: "",
  });
  const [selected, setSelected] = useState([]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [quizRes, verRes, bankRes] = await Promise.all([
        apiRequest(`/api/quizzes/${id}`),
        apiRequest(`/api/quizzes/${id}/versions`),
        apiRequest("/api/questions?limit=100"),
      ]);
      const qz = quizRes.data;
      setQuiz(qz);
      setVersions(verRes.data || []);
      setBankQuestions(bankRes.data || []);
      setSettings({
        title: qz.title,
        description: qz.description || "",
        durationMinutes: qz.durationMinutes,
        passingPercentage: qz.passingPercentage,
        maxAttempts: qz.maxAttempts === null || qz.maxAttempts === undefined ? "" : qz.maxAttempts,
      });
      setSelected(
        (qz.questions || []).map((item) => ({
          questionId: String(item.questionId),
          marks: item.marks,
          text: item.text,
          difficulty: item.difficulty,
        }))
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const isPublished = quiz?.status === "published";

  const handleSaveSettings = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await apiRequest(`/api/quizzes/${id}`, {
        method: "PATCH",
        body: {
          title: settings.title.trim(),
          description: settings.description.trim(),
          durationMinutes: Number(settings.durationMinutes),
          passingPercentage: Number(settings.passingPercentage),
          maxAttempts: settings.maxAttempts === "" ? null : Number(settings.maxAttempts),
        },
      });
      addToast("Quiz settings saved.", "success");
      await loadAll();
    } catch (err) {
      addToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const addQuestionToQuiz = (q) => {
    if (selected.some((item) => item.questionId === String(q.id))) return;
    setSelected((prev) => [
      ...prev,
      { questionId: String(q.id), marks: 1, text: q.text, difficulty: q.difficulty },
    ]);
  };

  const removeQuestionFromQuiz = (qId) => {
    setSelected((prev) => prev.filter((item) => item.questionId !== qId));
  };

  const updateQuestionMarks = (qId, marks) => {
    setSelected((prev) =>
      prev.map((item) => (item.questionId === qId ? { ...item, marks } : item))
    );
  };

  const handleSaveQuestions = async () => {
    setBusy(true);
    try {
      await apiRequest(`/api/quizzes/${id}/questions`, {
        method: "PUT",
        body: {
          questions: selected.map((item) => ({
            questionId: item.questionId,
            marks: Number(item.marks),
          })),
        },
      });
      addToast("Quiz questions updated.", "success");
      await loadAll();
    } catch (err) {
      addToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handlePublish = async () => {
    setBusy(true);
    try {
      const res = await apiRequest(`/api/quizzes/${id}/publish`, { method: "POST" });
      addToast(res.message, "success");
      await loadAll();
    } catch (err) {
      addToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleUnpublish = async () => {
    setBusy(true);
    try {
      await apiRequest(`/api/quizzes/${id}/unpublish`, { method: "POST" });
      addToast("Quiz unpublished. You can now edit and republish as a new version.", "info");
      await loadAll();
    } catch (err) {
      addToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = async () => {
    try {
      await downloadCsv(`/api/quizzes/${id}/results/export`, `quiz-${id}-results.csv`);
      addToast("CSV export downloaded.", "success");
    } catch (err) {
      addToast(err.message, "error");
    }
  };

  if (loading) {
    return (
      <div className="loading-center">
        <div className="spinner" />
      </div>
    );
  }

  if (error || !quiz) {
    return (
      <div className="card">
        <div className="card-body">
          <div className="alert alert-error">{error || "Quiz not found."}</div>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ marginTop: 14 }}
            onClick={() => navigate("/quizzes")}
          >
            <ArrowLeft size={16} /> Back to Quizzes
          </button>
        </div>
      </div>
    );
  }

  const availableQuestions = bankQuestions.filter(
    (q) => !selected.some((item) => item.questionId === String(q.id))
  );
  const draftTotalMarks = selected.reduce((sum, item) => sum + Number(item.marks || 0), 0);

  return (
    <div>
      <div className="page-header">
        <div>
          <Link to="/quizzes" className="helper-text" style={{ display: "inline-flex", alignItems: "center", gap: 4, marginBottom: 6 }}>
            <ArrowLeft size={14} /> Back to Quizzes
          </Link>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <h1>{quiz.title}</h1>
            <Badge value={quiz.status} />
            {quiz.currentVersionNumber > 0 && (
              <span className="badge badge-indigo">v{quiz.currentVersionNumber}</span>
            )}
          </div>
          <p>
            {quiz.subject?.code} · {formatDuration(quiz.durationMinutes)} · {quiz.totalMarks} marks ·{" "}
            Limit: {formatAttemptsLimit(quiz.maxAttempts)}
          </p>
        </div>

        <div className="actions-row">
          <Link to={`/quizzes/${id}/report`} className="btn btn-secondary">
            <BarChart3 size={16} />
            Report
          </Link>
          <button type="button" className="btn btn-secondary" onClick={handleExportCsv}>
            <Download size={16} />
            Export CSV
          </button>
          {isPublished ? (
            <button type="button" className="btn btn-danger-soft" onClick={handleUnpublish} disabled={busy}>
              <EyeOff size={16} />
              Unpublish
            </button>
          ) : (
            <button type="button" className="btn btn-success" onClick={handlePublish} disabled={busy}>
              <Send size={16} />
              Publish{quiz.currentVersionNumber > 0 ? ` v${quiz.currentVersionNumber + 1}` : ""}
            </button>
          )}
        </div>
      </div>

      {isPublished && (
        <div className="alert alert-info" style={{ marginBottom: 18 }}>
          <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>
            This quiz is published and locked so active attempts remain fair. Unpublish first to edit
            settings or questions—republishing freezes a new version snapshot.
          </span>
        </div>
      )}

      <div className="tabs">
        <button
          type="button"
          className={`tab-btn ${tab === "settings" ? "active" : ""}`}
          onClick={() => setTab("settings")}
        >
          Settings
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === "questions" ? "active" : ""}`}
          onClick={() => setTab("questions")}
        >
          Questions ({selected.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === "versions" ? "active" : ""}`}
          onClick={() => setTab("versions")}
        >
          Version History ({versions.length})
        </button>
      </div>

      {tab === "settings" && (
        <div className="card" style={{ maxWidth: 680 }}>
          <div className="card-body">
            <form className="form-stack" onSubmit={handleSaveSettings}>
              <div className="field">
                <label>Title</label>
                <input
                  className="input"
                  value={settings.title}
                  onChange={(e) => setSettings({ ...settings, title: e.target.value })}
                  disabled={isPublished}
                  required
                />
              </div>
              <div className="field">
                <label>Description</label>
                <textarea
                  className="textarea"
                  value={settings.description}
                  onChange={(e) => setSettings({ ...settings, description: e.target.value })}
                  disabled={isPublished}
                />
              </div>
              <div className="form-grid">
                <div className="field">
                  <label>Duration (minutes)</label>
                  <input
                    className="input"
                    type="number"
                    step="any"
                    min="0.02"
                    max="300"
                    value={settings.durationMinutes}
                    onChange={(e) => setSettings({ ...settings, durationMinutes: e.target.value })}
                    disabled={isPublished}
                    required
                  />
                </div>
                <div className="field">
                  <label>Passing Percentage (%)</label>
                  <input
                    className="input"
                    type="number"
                    min="0"
                    max="100"
                    value={settings.passingPercentage}
                    onChange={(e) => setSettings({ ...settings, passingPercentage: e.target.value })}
                    disabled={isPublished}
                    required
                  />
                </div>
              </div>
              <div className="field">
                <label>Max Attempts per Student (blank = unlimited)</label>
                <input
                  className="input"
                  type="number"
                  min="1"
                  step="1"
                  placeholder="Unlimited"
                  value={settings.maxAttempts}
                  onChange={(e) => setSettings({ ...settings, maxAttempts: e.target.value })}
                  disabled={isPublished}
                />
              </div>
              {!isPublished && (
                <div>
                  <button type="submit" className="btn btn-primary" disabled={busy}>
                    <Save size={15} /> Save Settings
                  </button>
                </div>
              )}
            </form>
          </div>
        </div>
      )}

      {tab === "questions" && (
        <div className="form-grid" style={{ alignItems: "start" }}>
          <div className="card">
            <div className="card-header">
              <h3>Selected Questions ({selected.length}) · {draftTotalMarks} marks</h3>
              {!isPublished && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={handleSaveQuestions}
                  disabled={busy}
                >
                  <Save size={14} /> Save Selection
                </button>
              )}
            </div>
            {selected.length === 0 ? (
              <div className="empty-state">
                <h3>No questions added</h3>
                <p>Pick questions from the bank on the right.</p>
              </div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Question</th>
                      <th style={{ width: 90 }}>Marks</th>
                      {!isPublished && <th style={{ width: 60 }} />}
                    </tr>
                  </thead>
                  <tbody>
                    {selected.map((item) => (
                      <tr key={item.questionId}>
                        <td>
                          <div style={{ fontWeight: 500 }}>{item.text}</div>
                          {item.difficulty && <Badge value={item.difficulty} />}
                        </td>
                        <td>
                          <input
                            className="input"
                            type="number"
                            step="0.25"
                            min="0.25"
                            max="1000"
                            value={item.marks}
                            disabled={isPublished}
                            onChange={(e) => updateQuestionMarks(item.questionId, e.target.value)}
                          />
                        </td>
                        {!isPublished && (
                          <td>
                            <button
                              type="button"
                              className="btn btn-danger-soft btn-icon"
                              onClick={() => removeQuestionFromQuiz(item.questionId)}
                              title="Remove"
                            >
                              <Trash2 size={14} />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card">
            <div className="card-header">
              <h3>Question Bank ({availableQuestions.length} available)</h3>
              <Link to="/questions" className="btn btn-ghost btn-sm">
                Manage bank
              </Link>
            </div>
            {availableQuestions.length === 0 ? (
              <div className="empty-state">
                <h3>No more questions available</h3>
                <p>All your questions are selected, or add more in Question Bank.</p>
              </div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Question</th>
                      <th style={{ width: 70 }} />
                    </tr>
                  </thead>
                  <tbody>
                    {availableQuestions.map((q) => (
                      <tr key={q.id}>
                        <td>
                          <div style={{ fontWeight: 500 }}>{q.text}</div>
                          <div className="actions-row" style={{ marginTop: 4 }}>
                            <span className="badge badge-indigo">{q.subject?.code}</span>
                            <Badge value={q.difficulty} />
                          </div>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={isPublished}
                            onClick={() => addQuestionToQuiz(q)}
                          >
                            <Plus size={14} /> Add
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "versions" && (
        <div className="form-stack">
          {versions.length === 0 ? (
            <div className="card">
              <div className="empty-state">
                <History size={28} />
                <h3>No published versions yet</h3>
                <p>Publish this quiz to freeze an immutable version snapshot.</p>
              </div>
            </div>
          ) : (
            versions.map((ver) => (
              <div className="card" key={ver.id}>
                <div className="card-header">
                  <div className="actions-row">
                    <span className="badge badge-indigo">Version {ver.versionNumber}</span>
                    <strong>{ver.title}</strong>
                  </div>
                  <span className="helper-text">
                    Published {formatDateTime(ver.publishedAt)} by {ver.publishedByName || "—"}
                  </span>
                </div>
                <div className="card-body">
                  <div className="quiz-meta" style={{ marginBottom: 12 }}>
                    <span>Duration: {formatDuration(ver.durationMinutes)}</span>
                    <span>Marks: {ver.totalMarks}</span>
                    <span>Pass: {ver.passingPercentage}%</span>
                    <span>Limit: {formatAttemptsLimit(ver.maxAttempts)}</span>
                    <span>Questions: {ver.questions?.length || 0}</span>
                  </div>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Question</th>
                          <th>Correct Answer</th>
                          <th>Marks</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(ver.questions || []).map((q, idx) => (
                          <tr key={q.id || idx}>
                            <td>{idx + 1}</td>
                            <td>{q.text}</td>
                            <td style={{ color: "var(--success)", fontWeight: 600 }}>
                              {q.correctOption}
                            </td>
                            <td>{q.marks}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};

export default QuizDetailPage;
