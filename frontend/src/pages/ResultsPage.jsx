import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Award, Eye } from "lucide-react";
import { apiRequest } from "../api";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import Badge from "../components/Badge";
import { formatDateTime } from "../utils/format";

const ResultsPage = () => {
  const { user } = useAuth();
  const { addToast } = useToast();
  const isStaff = user?.role === "admin" || user?.role === "instructor";

  const [results, setResults] = useState([]);
  const [quizzes, setQuizzes] = useState([]);
  const [quizId, setQuizId] = useState("");
  const [passed, setPassed] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest("/api/quizzes?limit=100")
      .then((res) => setQuizzes(res.data || []))
      .catch(() => {});
  }, []);

  const loadResults = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ limit: "50" });
      if (quizId) qs.set("quizId", quizId);
      if (passed) qs.set("passed", passed);
      const res = await apiRequest(`/api/results?${qs.toString()}`);
      setResults(res.data || []);
    } catch (err) {
      addToast(err.message, "error");
    } finally {
      setLoading(false);
    }
  }, [quizId, passed, addToast]);

  useEffect(() => {
    loadResults();
  }, [loadResults]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Results</h1>
          <p>
            {isStaff
              ? "Review auto-graded student results across your quizzes."
              : "View your graded scores and detailed answer breakdowns."}
          </p>
        </div>
      </div>

      <div className="card">
        <div className="toolbar">
          <select className="select" value={quizId} onChange={(e) => setQuizId(e.target.value)}>
            <option value="">All quizzes</option>
            {quizzes.map((qz) => (
              <option key={qz.id} value={qz.id}>
                {qz.title}
              </option>
            ))}
          </select>
          <select className="select" value={passed} onChange={(e) => setPassed(e.target.value)}>
            <option value="">Pass &amp; Fail</option>
            <option value="true">Passed only</option>
            <option value="false">Failed only</option>
          </select>
        </div>

        {loading ? (
          <div className="loading-center">
            <div className="spinner" />
          </div>
        ) : results.length === 0 ? (
          <div className="empty-state">
            <Award size={30} />
            <h3>No results found</h3>
            <p>Graded attempts will appear here automatically.</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Quiz</th>
                  {isStaff && <th>Student</th>}
                  <th>Version</th>
                  <th>Score</th>
                  <th>Percentage</th>
                  <th>Attempt</th>
                  <th>Result</th>
                  <th>Graded</th>
                  <th style={{ width: 90 }}>Details</th>
                </tr>
              </thead>
              <tbody>
                {results.map((res) => (
                  <tr key={res.id}>
                    <td style={{ fontWeight: 600 }}>{res.quizTitle}</td>
                    {isStaff && (
                      <td>
                        <div>{res.student?.name}</div>
                        <div className="helper-text">{res.student?.email}</div>
                      </td>
                    )}
                    <td>v{res.versionNumber}</td>
                    <td>
                      <strong>
                        {res.earnedMarks}/{res.totalMarks}
                      </strong>
                    </td>
                    <td>{res.percentage}%</td>
                    <td><Badge value={res.attemptStatus} /></td>
                    <td><Badge value={res.passed ? "pass" : "fail"} /></td>
                    <td>{formatDateTime(res.gradedAt)}</td>
                    <td>
                      <Link to={`/results/${res.id}`} className="btn btn-secondary btn-sm">
                        <Eye size={13} /> View
                      </Link>
                    </td>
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

export default ResultsPage;
