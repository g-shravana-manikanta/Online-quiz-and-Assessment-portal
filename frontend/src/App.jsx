import React from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./context/AuthContext";
import Layout from "./components/Layout";

import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import DashboardPage from "./pages/DashboardPage";
import SubjectsPage from "./pages/SubjectsPage";
import QuestionsPage from "./pages/QuestionsPage";
import QuizzesPage from "./pages/QuizzesPage";
import QuizDetailPage from "./pages/QuizDetailPage";
import QuizReportPage from "./pages/QuizReportPage";
import AttemptsPage from "./pages/AttemptsPage";
import TakeAttemptPage from "./pages/TakeAttemptPage";
import ResultsPage from "./pages/ResultsPage";
import ResultDetailPage from "./pages/ResultDetailPage";
import UsersPage from "./pages/UsersPage";
import ProfilePage from "./pages/ProfilePage";

const ProtectedRoute = ({ children, roles }) => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="loading-center" style={{ minHeight: "100vh" }}>
        <div className="spinner" />
        <span>Loading...</span>
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (roles && !roles.includes(user.role)) {
    return <Navigate to="/" replace />;
  }
  return <Layout>{children}</Layout>;
};

const PublicOnlyRoute = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="loading-center" style={{ minHeight: "100vh" }}>
        <div className="spinner" />
      </div>
    );
  }
  if (user) {
    return <Navigate to="/" replace />;
  }
  return children;
};

const App = () => (
  <Routes>
    <Route path="/login" element={<PublicOnlyRoute><LoginPage /></PublicOnlyRoute>} />
    <Route path="/register" element={<PublicOnlyRoute><RegisterPage /></PublicOnlyRoute>} />

    <Route path="/" element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />
    <Route path="/subjects" element={<ProtectedRoute><SubjectsPage /></ProtectedRoute>} />
    <Route
      path="/questions"
      element={
        <ProtectedRoute roles={["admin", "instructor"]}>
          <QuestionsPage />
        </ProtectedRoute>
      }
    />
    <Route path="/quizzes" element={<ProtectedRoute><QuizzesPage /></ProtectedRoute>} />
    <Route
      path="/quizzes/:id"
      element={
        <ProtectedRoute roles={["admin", "instructor"]}>
          <QuizDetailPage />
        </ProtectedRoute>
      }
    />
    <Route
      path="/quizzes/:id/report"
      element={
        <ProtectedRoute roles={["admin", "instructor"]}>
          <QuizReportPage />
        </ProtectedRoute>
      }
    />
    <Route path="/attempts" element={<ProtectedRoute><AttemptsPage /></ProtectedRoute>} />
    <Route
      path="/attempts/:id"
      element={
        <ProtectedRoute roles={["student"]}>
          <TakeAttemptPage />
        </ProtectedRoute>
      }
    />
    <Route path="/results" element={<ProtectedRoute><ResultsPage /></ProtectedRoute>} />
    <Route path="/results/:id" element={<ProtectedRoute><ResultDetailPage /></ProtectedRoute>} />
    <Route
      path="/users"
      element={
        <ProtectedRoute roles={["admin"]}>
          <UsersPage />
        </ProtectedRoute>
      }
    />
    <Route path="/profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />

    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes>
);

export default App;
