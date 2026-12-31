import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Plus,
  Search,
  Clock,
  Award,
  Repeat,
  Play,
  ClipboardList,
  BarChart3,
  Eye,
  Trash2,
} from "lucide-react";
import { apiRequest } from "../api";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import Badge from "../components/Badge";
import Modal from "../components/Modal";
import { formatDuration, formatAttemptsLimit } from "../utils/format";

const EMPTY_FORM = {
  title: "",
  description: "",
  subjectId: "",
  durationMinutes: 15,
  passingPercentage: 40,
  maxAttempts: "",
};

const QuizzesPage = () => {
  const { user } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();
  const isStaff = user?.role === "admin" || user?.role === "instructor";

  const [quizzes, setQuizzes] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("");
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [startingQuizId, setStartingQuizId] = useState(null);

  useEffect(() => {
    apiRequest("/api/subjects?limit=100")
      .then((res) => setSubjects(res.data || []))
      .catch(() => {});
  }, []);

  const loadQuizzes = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ limit: "50" });
      if (search.trim()) qs.set("search", search.trim());
      if (isStaff && statusFilter) qs.set("status", statusFilter);
      if (subjectFilter) qs.set("subjectId", subjectFilter);
      const res = await apiRequest(`/api/quizzes?${qs.toString()}`);
      setQuizzes(res.data || []);
    } catch (err) {
      addToast(err.message, "error");
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, subjectFilter, isStaff, addToast]);

  useEffect(() => {
    const timer = setTimeout(loadQuizzes, 200);
    return () => clearTimeout(timer);
  }, [loadQuizzes]);

  const handleCreate = async (event) => {
    event.preventDefault();
    setFormError("");
    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        description: form.description.trim(),
        subjectId: form.subjectId,
        durationMinutes: Number(form.durationMinutes),
        passingPercentage: Number(form.passingPercentage),
        maxAttempts: form.maxAttempts === "" ? null : Number(form.maxAttempts),
      };
      const res = await apiRequest("/api/quizzes", { method: "POST", body: payload });
      addToast("Quiz draft created! Now add questions and publish.", "success");
      setModalOpen(false);
      navigate(`/quizzes/${res.data.id}`);
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleStartAttempt = async (quiz) => {
    setStartingQuizId(quiz.id);
    try {
      const res = await apiRequest(`/api/quizzes/${quiz.id}/attempts`, { method: "POST" });
      navigate(`/attempts/${res.data.attempt.id}`);
    } catch (err) {
      if (err.code === "ACTIVE_ATTEMPT_EXISTS" && err.details?.attemptId) {
        addToast("Resuming your active attempt.", "info");
        navigate(`/attempts/${err.details.attemptId}`);
        return;
      }
      addToast(err.message, "error");
    } finally {
      setStartingQuizId(null);
    }
  };

  const handleDelete = async (quiz) => {
    if (!window.confirm(`Delete quiz "${quiz.title}"?`)) return;
    try {
      await apiRequest(`/api/quizzes/${quiz.id}`, { method: "DELETE" });
      addToast("Quiz deleted.", "success");
      loadQuizzes();
    } catch (err) {
      addToast(err.message, "error");
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>{isStaff ? "Quizzes" : "Available Quizzes"}</h1>
          <p>
            {isStaff
              ? "Build timed assessments, set attempt limits, publish frozen versions, and inspect reports."
              : "Choose a published quiz to begin a timed attempt."}
          </p>
        </div>
        {isStaff && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setForm({
                ...EMPTY_FORM,
                subjectId: subjects[0]?.id ? String(subjects[0].id) : "",
              });
              setFormError("");
              setModalOpen(true);
            }}
          >
            <Plus size={16} />
            New Quiz
          </button>
        )}
      </div>

      <div className="card" style={{ marginBottom: isStaff ? 0 : 18 }}>
        <div className="toolbar" style={{ borderBottom: isStaff ? undefined : "none" }}>
          <div className="search-box">
            <Search size={16} />
            <input
              className="input"
              placeholder="Search quizzes..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            className="select"
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
          >
            <option value="">All subjects</option>
            {subjects.map((sub) => (
              <option key={sub.id} value={sub.id}>
                {sub.code} — {sub.name}
              </option>
            ))}
          </select>
          {isStaff && (
            <select
              className="select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All statuses</option>
              <option value="draft">Draft</option>
              <option value="published">Published</option>
              <option value="unpublished">Unpublished</option>
            </select>
          )}
        </div>

        {isStaff &&
          (loading ? (
            <div className="loading-center">
              <div className="spinner" />
            </div>
          ) : quizzes.length === 0 ? (
            <div className="empty-state">
              <ClipboardList size={30} />
              <h3>No quizzes found</h3>
              <p>Create a draft quiz to get started.</p>
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Quiz</th>
                    <th>Subject</th>
                    <th>Duration</th>
                    <th>Marks</th>
                    <th>Limit</th>
                    <th>Version</th>
                    <th>Status</th>
                    <th style={{ width: 150 }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {quizzes.map((quiz) => (
                    <tr key={quiz.id}>
                      <td>
                        <Link
                          to={`/quizzes/${quiz.id}`}
                          style={{ fontWeight: 600, color: "var(--primary-text)" }}
                        >
                          {quiz.title}
                        </Link>
                        <div className="helper-text">{quiz.questionCount} questions</div>
                      </td>
                      <td>
                        <span className="badge badge-indigo">{quiz.subject?.code || "—"}</span>
                      </td>
                      <td>{formatDuration(quiz.durationMinutes)}</td>
                      <td>{quiz.totalMarks}</td>
                      <td>{formatAttemptsLimit(quiz.maxAttempts)}</td>
                      <td>{quiz.currentVersionNumber > 0 ? `v${quiz.currentVersionNumber}` : "—"}</td>
                      <td><Badge value={quiz.status} /></td>
                      <td>
                        <div className="actions-row">
                          <Link
                            to={`/quizzes/${quiz.id}`}
                            className="btn btn-ghost btn-icon"
                            title="Manage quiz"
                          >
                            <Eye size={15} />
                          </Link>
                          <Link
                            to={`/quizzes/${quiz.id}/report`}
                            className="btn btn-ghost btn-icon"
                            title="Performance report"
                          >
                            <BarChart3 size={15} />
                          </Link>
                          <button
                            type="button"
                            className="btn btn-danger-soft btn-icon"
                            onClick={() => handleDelete(quiz)}
                            title="Delete quiz"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
      </div>

      {!isStaff &&
        (loading ? (
          <div className="loading-center">
            <div className="spinner" />
          </div>
        ) : quizzes.length === 0 ? (
          <div className="card">
            <div className="empty-state">
              <ClipboardList size={30} />
              <h3>No published quizzes available</h3>
              <p>Check back once your instructor publishes an assessment.</p>
            </div>
          </div>
        ) : (
          <div className="grid-cards">
            {quizzes.map((quiz) => (
              <div className="quiz-card" key={quiz.id}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span className="badge badge-indigo">{quiz.subject?.code || "Quiz"}</span>
                  {quiz.currentVersionNumber > 0 && (
                    <span className="helper-text">v{quiz.currentVersionNumber}</span>
                  )}
                </div>
                <div>
                  <div className="quiz-card-title">{quiz.title}</div>
                  <p className="quiz-card-desc">
                    {quiz.description || "Timed multiple-choice assessment."}
                  </p>
                </div>
                <div className="quiz-meta">
                  <span>
                    <Clock size={14} />
                    {formatDuration(quiz.durationMinutes)}
                  </span>
                  <span>
                    <Award size={14} />
                    {quiz.totalMarks} marks ({quiz.passingPercentage}% pass)
                  </span>
                  <span>
                    <Repeat size={14} />
                    {formatAttemptsLimit(quiz.maxAttempts)}
                  </span>
                </div>
                <div className="quiz-card-footer">
                  <span className="helper-text">{quiz.questionCount} questions</span>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={startingQuizId === quiz.id}
                    onClick={() => handleStartAttempt(quiz)}
                  >
                    <Play size={14} />
                    {startingQuizId === quiz.id ? "Starting..." : "Start Quiz"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        ))}

      {modalOpen && (
        <Modal
          title="Create Draft Quiz"
          onClose={() => setModalOpen(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
                Cancel
              </button>
              <button type="submit" form="quiz-create-form" className="btn btn-primary" disabled={saving}>
                {saving ? "Creating..." : "Create Draft"}
              </button>
            </>
          }
        >
          {formError && (
            <div className="alert alert-error" style={{ marginBottom: 14 }}>
              {formError}
            </div>
          )}
          <form id="quiz-create-form" className="form-stack" onSubmit={handleCreate}>
            <div className="field">
              <label>Quiz Title</label>
              <input
                className="input"
                placeholder="Midterm Assessment — DSA"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                minLength={3}
                required
              />
            </div>

            <div className="field">
              <label>Subject</label>
              <select
                className="select"
                value={form.subjectId}
                onChange={(e) => setForm({ ...form, subjectId: e.target.value })}
                required
              >
                <option value="">Select subject</option>
                {subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.code} — {sub.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label>Description</label>
              <textarea
                className="textarea"
                placeholder="Optional instructions for students"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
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
                  value={form.durationMinutes}
                  onChange={(e) => setForm({ ...form, durationMinutes: e.target.value })}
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
                  value={form.passingPercentage}
                  onChange={(e) => setForm({ ...form, passingPercentage: e.target.value })}
                  required
                />
              </div>
            </div>

            <div className="field">
              <label>Max Attempts per Student (optional)</label>
              <input
                className="input"
                type="number"
                min="1"
                step="1"
                placeholder="Leave blank for unlimited"
                value={form.maxAttempts}
                onChange={(e) => setForm({ ...form, maxAttempts: e.target.value })}
              />
              <span className="helper-text">
                Counts across all quiz versions so republishing does not grant extra free retakes.
              </span>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};

export default QuizzesPage;
