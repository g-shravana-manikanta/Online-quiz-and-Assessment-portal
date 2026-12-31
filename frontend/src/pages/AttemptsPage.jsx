import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Clock, Play } from "lucide-react";
import { apiRequest } from "../api";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import Badge from "../components/Badge";
import { formatDateTime } from "../utils/format";

const AttemptsPage = () => {
  const { user } = useAuth();
  const { addToast } = useToast();
  const isStaff = user?.role === "admin" || user?.role === "instructor";

  const [attempts, setAttempts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest("/api/attempts?limit=50")
      .then((res) => setAttempts(res.data || []))
      .catch((err) => addToast(err.message, "error"))
      .finally(() => setLoading(false));
  }, [addToast]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Attempts</h1>
          <p>
            {isStaff
              ? "Review student attempts across your quizzes."
              : "Resume active attempts or review past submissions."}
          </p>
        </div>
      </div>

      <div className="card">
        {loading ? (
          <div className="loading-center">
            <div className="spinner" />
          </div>
        ) : attempts.length === 0 ? (
          <div className="empty-state">
            <Clock size={30} />
            <h3>No attempts yet</h3>
            <p>{isStaff ? "Student attempts will appear here." : "Start a quiz from the Quizzes page."}</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Quiz</th>
                  {isStaff && <th>Student</th>}
                  <th>Version</th>
                  <th>Status</th>
                  <th>Started</th>
                  <th>Deadline</th>
                  <th>Submitted</th>
                  {!isStaff && <th style={{ width: 110 }}>Action</th>}
                </tr>
              </thead>
              <tbody>
                {attempts.map((att) => (
                  <tr key={att.id}>
                    <td style={{ fontWeight: 600 }}>{att.quizTitle}</td>
                    {isStaff && (
                      <td>
                        <div>{att.studentName}</div>
                        <div className="helper-text">{att.studentEmail}</div>
                      </td>
                    )}
                    <td>v{att.versionNumber}</td>
                    <td><Badge value={att.status} /></td>
                    <td>{formatDateTime(att.startedAt)}</td>
                    <td>{formatDateTime(att.deadline)}</td>
                    <td>{formatDateTime(att.submittedAt)}</td>
                    {!isStaff && (
                      <td>
                        {att.status === "in_progress" ? (
                          <Link to={`/attempts/${att.id}`} className="btn btn-primary btn-sm">
                            <Play size={13} /> Resume
                          </Link>
                        ) : (
                          <Link to="/results" className="btn btn-secondary btn-sm">
                            Results
                          </Link>
                        )}
                      </td>
                    )}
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

export default AttemptsPage;
