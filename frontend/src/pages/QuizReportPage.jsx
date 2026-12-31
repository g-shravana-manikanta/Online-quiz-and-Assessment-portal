import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Download, Award, Users, CheckCircle2, Clock } from "lucide-react";
import { apiRequest, downloadCsv } from "../api";
import { useToast } from "../context/ToastContext";
import Badge from "../components/Badge";

const QuizReportPage = () => {
  const { id } = useParams();
  const { addToast } = useToast();

  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    apiRequest(`/api/quizzes/${id}/report`)
      .then((res) => setReport(res.data))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [id]);

  const handleExport = async () => {
    try {
      await downloadCsv(`/api/quizzes/${id}/results/export`, `quiz-${id}-results.csv`);
      addToast("Results CSV downloaded.", "success");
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

  if (error || !report) {
    return (
      <div className="card">
        <div className="card-body">
          <div className="alert alert-error">{error || "Could not load report."}</div>
          <Link to="/quizzes" className="btn btn-secondary" style={{ marginTop: 14 }}>
            <ArrowLeft size={16} /> Back to Quizzes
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
            to={`/quizzes/${id}`}
            className="helper-text"
            style={{ display: "inline-flex", alignItems: "center", gap: 4, marginBottom: 6 }}
          >
            <ArrowLeft size={14} /> Back to Quiz
          </Link>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <h1>{report.quiz.title} — Report</h1>
            <Badge value={report.quiz.status} />
          </div>
          <p>
            Total marks: {report.quiz.totalMarks} · Passing: {report.quiz.passingPercentage}% · Version:{" "}
            {report.quiz.currentVersionNumber > 0 ? `v${report.quiz.currentVersionNumber}` : "—"}
          </p>
        </div>

        <button type="button" className="btn btn-primary" onClick={handleExport}>
          <Download size={16} />
          Export CSV
        </button>
      </div>

      <div className="grid-stats">
        <div className="stat-card">
          <div className="stat-icon indigo"><Users size={20} /></div>
          <div>
            <div className="stat-label">Total Attempts</div>
            <div className="stat-value">{report.totalAttempts}</div>
            <div className="helper-text">
              {report.submittedAttempts} submitted · {report.timedOutAttempts} timed out
            </div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon green"><CheckCircle2 size={20} /></div>
          <div>
            <div className="stat-label">Pass Rate</div>
            <div className="stat-value">{report.passRate}%</div>
            <div className="helper-text">
              {report.passCount} passed · {report.failCount} failed
            </div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon amber"><Award size={20} /></div>
          <div>
            <div className="stat-label">Average Score</div>
            <div className="stat-value">
              {report.averageScore}{" "}
              <span style={{ fontSize: 14, color: "var(--text-muted)" }}>
                ({report.averagePercentage}%)
              </span>
            </div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon indigo"><Clock size={20} /></div>
          <div>
            <div className="stat-label">High / Low Score</div>
            <div className="stat-value">
              {report.highestScore} / {report.lowestScore}
            </div>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2>Question Accuracy</h2>
        </div>
        {report.questionAccuracy.length === 0 ? (
          <div className="empty-state">
            <h3>No graded responses yet</h3>
            <p>Question accuracy bars appear once students finish this quiz.</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Question</th>
                  <th style={{ width: 220 }}>Accuracy</th>
                  <th>Correct</th>
                  <th>Wrong</th>
                  <th>Blank</th>
                </tr>
              </thead>
              <tbody>
                {report.questionAccuracy.map((stat, idx) => (
                  <tr key={idx}>
                    <td style={{ maxWidth: 380 }}>{stat.questionText}</td>
                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <div className="progress-track" style={{ flex: 1 }}>
                          <div
                            className={`progress-fill ${
                              stat.accuracyPercentage >= 70
                                ? "green"
                                : stat.accuracyPercentage >= 40
                                ? "amber"
                                : "red"
                            }`}
                            style={{ width: `${stat.accuracyPercentage}%` }}
                          />
                        </div>
                        <span style={{ fontWeight: 600, minWidth: 42 }}>
                          {stat.accuracyPercentage}%
                        </span>
                      </div>
                    </td>
                    <td style={{ color: "var(--success)", fontWeight: 600 }}>{stat.correctCount}</td>
                    <td style={{ color: "var(--danger)" }}>{stat.incorrectCount}</td>
                    <td style={{ color: "var(--text-muted)" }}>{stat.unansweredCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default QuizReportPage;
