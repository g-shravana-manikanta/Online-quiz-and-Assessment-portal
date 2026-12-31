import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ClipboardList,
  HelpCircle,
  Clock,
  Award,
  BookOpen,
  ArrowRight,
  Users,
} from "lucide-react";
import { apiRequest } from "../api";
import { useAuth } from "../context/AuthContext";
import Badge from "../components/Badge";
import { formatDateTime, formatDuration, formatAttemptsLimit } from "../utils/format";

const DashboardPage = () => {
  const { user } = useAuth();
  const isStaff = user?.role === "admin" || user?.role === "instructor";
  const isAdmin = user?.role === "admin";

  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    quizzes: 0,
    attempts: 0,
    results: 0,
    questions: 0,
    subjects: 0,
    users: 0,
  });
  const [recentQuizzes, setRecentQuizzes] = useState([]);
  const [recentResults, setRecentResults] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const requests = [
          apiRequest("/api/quizzes?limit=5"),
          apiRequest("/api/attempts?limit=5"),
          apiRequest("/api/results?limit=5"),
          apiRequest("/api/subjects?limit=1"),
        ];
        if (isStaff) requests.push(apiRequest("/api/questions?limit=1"));
        if (isAdmin) requests.push(apiRequest("/api/users?limit=1"));

        const responses = await Promise.all(requests);
        if (!active) return;

        const [quizzesRes, attemptsRes, resultsRes, subjectsRes, questionsRes, usersRes] = responses;
        setStats({
          quizzes: quizzesRes.meta?.total ?? quizzesRes.data.length,
          attempts: attemptsRes.meta?.total ?? attemptsRes.data.length,
          results: resultsRes.meta?.total ?? resultsRes.data.length,
          subjects: subjectsRes.meta?.total ?? subjectsRes.data.length,
          questions: questionsRes?.meta?.total ?? 0,
          users: usersRes?.meta?.total ?? 0,
        });
        setRecentQuizzes(quizzesRes.data || []);
        setRecentResults(resultsRes.data || []);
      } catch (err) {
        if (active) setError(err.message);
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [isStaff, isAdmin]);

  if (loading) {
    return (
      <div className="loading-center">
        <div className="spinner" />
        <span>Loading dashboard...</span>
      </div>
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Welcome, {user?.name}</h1>
          <p>
            {isAdmin
              ? "Manage accounts, question banks, quizzes, and assessment results."
              : isStaff
              ? "Create questions, publish timed quizzes, and review student performance."
              : "Browse published quizzes, attempt timed assessments, and track your scores."}
          </p>
        </div>
        <div className="actions-row">
          {isStaff ? (
            <>
              <Link to="/questions" className="btn btn-secondary">
                <HelpCircle size={16} />
                Question Bank
              </Link>
              <Link to="/quizzes" className="btn btn-primary">
                <ClipboardList size={16} />
                Manage Quizzes
              </Link>
            </>
          ) : (
            <Link to="/quizzes" className="btn btn-primary">
              Browse Quizzes
              <ArrowRight size={16} />
            </Link>
          )}
        </div>
      </div>

      {error && (
        <div className="alert alert-error" style={{ marginBottom: 18 }}>
          <span>{error}</span>
        </div>
      )}

      <div className="grid-stats">
        <div className="stat-card">
          <div className="stat-icon indigo"><ClipboardList size={20} /></div>
          <div>
            <div className="stat-label">{isStaff ? "Quizzes" : "Published Quizzes"}</div>
            <div className="stat-value">{stats.quizzes}</div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon amber"><Clock size={20} /></div>
          <div>
            <div className="stat-label">Attempts</div>
            <div className="stat-value">{stats.attempts}</div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon green"><Award size={20} /></div>
          <div>
            <div className="stat-label">Graded Results</div>
            <div className="stat-value">{stats.results}</div>
          </div>
        </div>

        {isStaff ? (
          <div className="stat-card">
            <div className="stat-icon indigo"><HelpCircle size={20} /></div>
            <div>
              <div className="stat-label">Questions</div>
              <div className="stat-value">{stats.questions}</div>
            </div>
          </div>
        ) : (
          <div className="stat-card">
            <div className="stat-icon indigo"><BookOpen size={20} /></div>
            <div>
              <div className="stat-label">Subjects</div>
              <div className="stat-value">{stats.subjects}</div>
            </div>
          </div>
        )}

        {isAdmin && (
          <div className="stat-card">
            <div className="stat-icon red"><Users size={20} /></div>
            <div>
              <div className="stat-label">Total Users</div>
              <div className="stat-value">{stats.users}</div>
            </div>
          </div>
        )}
      </div>

      <div className="form-grid" style={{ alignItems: "start" }}>
        <div className="card">
          <div className="card-header">
            <h2>{isStaff ? "Recent Quizzes" : "Available Quizzes"}</h2>
            <Link to="/quizzes" className="btn btn-ghost btn-sm">
              View all <ArrowRight size={14} />
            </Link>
          </div>
          {recentQuizzes.length === 0 ? (
            <div className="empty-state">
              <ClipboardList size={28} />
              <h3>No quizzes yet</h3>
              <p>{isStaff ? "Create your first quiz in Quizzes." : "No published quizzes available."}</p>
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Title</th>
                    <th>Duration</th>
                    <th>Limit</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {recentQuizzes.map((quiz) => (
                    <tr key={quiz.id}>
                      <td>
                        <Link
                          to={isStaff ? `/quizzes/${quiz.id}` : "/quizzes"}
                          style={{ fontWeight: 600, color: "var(--primary-text)" }}
                        >
                          {quiz.title}
                        </Link>
                        <div className="helper-text">{quiz.subject?.name || "—"}</div>
                      </td>
                      <td>{formatDuration(quiz.durationMinutes)}</td>
                      <td>{formatAttemptsLimit(quiz.maxAttempts)}</td>
                      <td><Badge value={quiz.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <h2>Recent Results</h2>
            <Link to="/results" className="btn btn-ghost btn-sm">
              View all <ArrowRight size={14} />
            </Link>
          </div>
          {recentResults.length === 0 ? (
            <div className="empty-state">
              <Award size={28} />
              <h3>No results yet</h3>
              <p>Completed and timed-out attempts appear here automatically.</p>
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Quiz</th>
                    {isStaff && <th>Student</th>}
                    <th>Score</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {recentResults.map((res) => (
                    <tr key={res.id}>
                      <td>
                        <Link
                          to={`/results/${res.id}`}
                          style={{ fontWeight: 600, color: "var(--primary-text)" }}
                        >
                          {res.quizTitle}
                        </Link>
                        <div className="helper-text">{formatDateTime(res.gradedAt)}</div>
                      </td>
                      {isStaff && <td>{res.student?.name || "—"}</td>}
                      <td>
                        <strong>
                          {res.earnedMarks}/{res.totalMarks}
                        </strong>{" "}
                        <span className="helper-text">({res.percentage}%)</span>
                      </td>
                      <td><Badge value={res.passed ? "pass" : "fail"} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default DashboardPage;
