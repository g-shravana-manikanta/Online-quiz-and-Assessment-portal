import React, { useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  BookOpen,
  HelpCircle,
  ClipboardList,
  Clock,
  Award,
  Users,
  UserCircle,
  LogOut,
  Menu,
  GraduationCap,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";

const PAGE_TITLES = [
  { match: /^\/$/, title: "Dashboard" },
  { match: /^\/subjects/, title: "Subjects" },
  { match: /^\/questions/, title: "Question Bank" },
  { match: /^\/quizzes\/[^/]+\/report/, title: "Quiz Report" },
  { match: /^\/quizzes\/[^/]+/, title: "Quiz Details" },
  { match: /^\/quizzes/, title: "Quizzes" },
  { match: /^\/attempts\/[^/]+/, title: "Quiz Attempt" },
  { match: /^\/attempts/, title: "Attempts" },
  { match: /^\/results\/[^/]+/, title: "Result Breakdown" },
  { match: /^\/results/, title: "Results" },
  { match: /^\/users/, title: "User Management" },
  { match: /^\/profile/, title: "Profile" },
];

const getInitials = (name = "") =>
  name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("") || "U";

const Layout = ({ children }) => {
  const { user, backendInfo, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const pageTitle =
    PAGE_TITLES.find((entry) => entry.match.test(location.pathname))?.title || "QuizPortal";

  const isStaff = user?.role === "admin" || user?.role === "instructor";
  const isAdmin = user?.role === "admin";

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  const closeSidebar = () => setSidebarOpen(false);

  return (
    <div className="app-shell">
      <div
        className={`sidebar-backdrop ${sidebarOpen ? "open" : ""}`}
        onClick={closeSidebar}
      />

      <aside className={`sidebar ${sidebarOpen ? "open" : ""}`}>
        <div className="sidebar-brand">
          <div className="brand-icon">
            <GraduationCap size={19} />
          </div>
          <div>
            <span className="brand-title">QuizPortal</span>
            <span className="brand-sub">Assessment Platform</span>
          </div>
        </div>

        <nav className="sidebar-nav">
          <div className="nav-section-label">Overview</div>
          <NavLink to="/" end className="nav-link" onClick={closeSidebar}>
            <LayoutDashboard size={17} />
            Dashboard
          </NavLink>
          <NavLink to="/quizzes" className="nav-link" onClick={closeSidebar}>
            <ClipboardList size={17} />
            Quizzes
          </NavLink>
          <NavLink to="/attempts" className="nav-link" onClick={closeSidebar}>
            <Clock size={17} />
            Attempts
          </NavLink>
          <NavLink to="/results" className="nav-link" onClick={closeSidebar}>
            <Award size={17} />
            Results
          </NavLink>

          <div className="nav-section-label">Library</div>
          <NavLink to="/subjects" className="nav-link" onClick={closeSidebar}>
            <BookOpen size={17} />
            Subjects
          </NavLink>
          {isStaff && (
            <NavLink to="/questions" className="nav-link" onClick={closeSidebar}>
              <HelpCircle size={17} />
              Question Bank
            </NavLink>
          )}

          {isAdmin && (
            <>
              <div className="nav-section-label">Administration</div>
              <NavLink to="/users" className="nav-link" onClick={closeSidebar}>
                <Users size={17} />
                Users
              </NavLink>
            </>
          )}

          <div className="nav-section-label">Account</div>
          <NavLink to="/profile" className="nav-link" onClick={closeSidebar}>
            <UserCircle size={17} />
            Profile
          </NavLink>
        </nav>

        <div className="sidebar-footer">
          <div className="user-chip">
            <div className="avatar">{getInitials(user?.name)}</div>
            <div className="user-chip-info">
              <div className="user-chip-name">{user?.name}</div>
              <div className="user-chip-role">{user?.role}</div>
            </div>
          </div>
          <button type="button" className="btn btn-secondary btn-sm btn-block" onClick={handleLogout}>
            <LogOut size={15} />
            Sign Out
          </button>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="menu-toggle"
              onClick={() => setSidebarOpen((open) => !open)}
              aria-label="Toggle menu"
            >
              <Menu size={18} />
            </button>
            <span className="page-title">{pageTitle}</span>
          </div>

          <div className="db-pill" title="Connected backend status">
            <span className={`db-dot ${backendInfo.online ? "" : "offline"}`} />
            {backendInfo.online ? `${backendInfo.database || "API"} online` : "Backend offline"}
          </div>
        </header>

        <main className="content">{children}</main>
      </div>
    </div>
  );
};

export default Layout;
