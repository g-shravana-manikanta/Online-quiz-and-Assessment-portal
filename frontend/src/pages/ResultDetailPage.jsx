import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  MinusCircle,
  RefreshCw,
  Trash2,
  Save,
} from "lucide-react";
import { apiRequest } from "../api";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import Badge from "../components/Badge";
import { formatDateTime } from "../utils/format";

const ResultDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { addToast } = useToast();
  const isAdmin = user?.role === "admin";

  const [result, setResult] = useState(null);
  const [remarks, setRemarks] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const loadResult = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await apiRequest(`/api/results/${id}`);
      setResult(res.data);
      setRemarks(res.data.remarks || "");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadResult();
  }, [loadResult]);

  const handleSaveRemarks = async () => {
    setBusy(true);
    try {
      await apiRequest(`/api/results/${id}`, { method: "PATCH", body: { remarks } });
      addToast("Remarks updated.", "success");
      loadResult();
    } catch (err) {
      addToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleRegrade = async () => {
    setBusy(true);
    try {
      await apiRequest(`/api/results/${id}`, { method: "PATCH", body: { regrade: true } });
      addToast("Result regraded from frozen version key.", "success");
      loadResult();
    } catch (err) {
      addToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm("Delete this result record?")) return;
    setBusy(true);
    try {
      await apiRequest(`/api/results/${id}`, { method: "DELETE" });
      addToast("Result deleted.", "success");
      navigate("/results");
    } catch (err) {
      addToast(err.message, "error");
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="loading-center">
        <div className="spinner" />
      </div>
    );
  }

  if (error || !result) {
    return (
      <div className="card">
        <div className="card-body">
          <div className="alert alert-error">{error || "Result not found."}</div>
          <Link to="/results" className="btn btn-secondary" style={{ marginTop: 14 }}>
            <ArrowLeft size={16} /> Back to Results
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <Link
            to="/results"
            className="helper-text"
            style={{ display: "inline-flex", alignItems: "center", gap: 4, marginBottom: 6 }}
          >
            <ArrowLeft size={14} /> Back to Results
          </Link>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <h1>{result.quizTitle}</h1>
            <Badge value={result.passed ? "pass" : "fail"} />
            <Badge value={result.attemptStatus} />
            <span className="badge badge-indigo">v{result.versionNumber}</span>
          </div>
          <p>
            {result.student ? `${result.student.name} (${result.student.email}) · ` : ""}
            Graded {formatDateTime(result.gradedAt)}
          </p>
        </div>

        {isAdmin && (
          <div className="actions-row">
            <button type="button" className="btn btn-secondary" onClick={handleRegrade} disabled={busy}>
              <RefreshCw size={15} /> Regrade
            </button>
            <button type="button" className="btn btn-danger-soft" onClick={handleDelete} disabled={busy}>
              <Trash2 size={15} /> Delete
            </button>
          </div>
        )}
      </div>

      <div className="grid-stats">
        <div className="stat-card">
          <div className={`stat-icon ${result.passed ? "green" : "red"}`}>
            {result.passed ? <CheckCircle2 size={22} /> : <XCircle size={22} />}
          </div>
          <div>
            <div className="stat-label">Score</div>
            <div className="stat-value">
              {result.earnedMarks} / {result.totalMarks}
            </div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon indigo"><CheckCircle2 size={20} /></div>
          <div style={{ flex: 1 }}>
            <div className="stat-label">Percentage (Pass: {result.passingPercentage}%)</div>
            <div className="stat-value" style={{ marginBottom: 6 }}>{result.percentage}%</div>
            <div className="progress-track">
              <div
                className={`progress-fill ${result.passed ? "green" : "red"}`}
                style={{ width: `${Math.min(100, result.percentage)}%` }}
              />
            </div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon green"><CheckCircle2 size={20} /></div>
          <div>
            <div className="stat-label">Correct / Wrong / Blank</div>
            <div className="stat-value" style={{ fontSize: 19 }}>
              {result.correctCount} / {result.incorrectCount} / {result.unansweredCount}
            </div>
          </div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <div className="card-header">
          <h2>Question Breakdown</h2>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Question</th>
                <th>Your Answer</th>
                <th>Correct Answer</th>
                <th>Marks</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {(result.breakdown || []).map((item, idx) => (
                <tr key={idx}>
                  <td>{idx + 1}</td>
                  <td style={{ maxWidth: 360 }}>{item.questionText}</td>
                  <td>
                    {item.selectedOption !== null && item.selectedOption !== undefined
                      ? item.selectedOption
                      : <span className="helper-text">Unanswered</span>}
                  </td>
                  <td style={{ color: "var(--success)", fontWeight: 600 }}>{item.correctOption}</td>
                  <td>
                    {item.marksAwarded} / {item.maxMarks}
                  </td>
                  <td>
                    {item.selectedOption === null || item.selectedOption === undefined ? (
                      <span className="badge badge-slate">
                        <MinusCircle size={12} /> Blank
                      </span>
                    ) : item.isCorrect ? (
                      <span className="badge badge-green">
                        <CheckCircle2 size={12} /> Correct
                      </span>
                    ) : (
                      <span className="badge badge-red">
                        <XCircle size={12} /> Wrong
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {(isAdmin || result.remarks) && (
        <div className="card">
          <div className="card-header">
            <h3>Remarks</h3>
          </div>
          <div className="card-body">
            {isAdmin ? (
              <div className="form-stack">
                <textarea
                  className="textarea"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Optional instructor/admin note..."
                />
                <div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={busy}
                    onClick={handleSaveRemarks}
                  >
                    <Save size={14} /> Save Remarks
                  </button>
                </div>
              </div>
            ) : (
              <p style={{ color: "var(--text-secondary)" }}>{result.remarks}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default ResultDetailPage;
