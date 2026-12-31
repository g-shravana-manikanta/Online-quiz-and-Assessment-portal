import React, { useCallback, useEffect, useState } from "react";
import { Plus, Search, Pencil, Trash2, BookOpen } from "lucide-react";
import { apiRequest } from "../api";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import Modal from "../components/Modal";

const EMPTY_FORM = { name: "", code: "", description: "" };

const SubjectsPage = () => {
  const { user } = useAuth();
  const { addToast } = useToast();
  const isStaff = user?.role === "admin" || user?.role === "instructor";

  const [subjects, setSubjects] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const loadSubjects = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ limit: "100" });
      if (search.trim()) qs.set("search", search.trim());
      const res = await apiRequest(`/api/subjects?${qs.toString()}`);
      setSubjects(res.data || []);
    } catch (err) {
      addToast(err.message, "error");
    } finally {
      setLoading(false);
    }
  }, [search, addToast]);

  useEffect(() => {
    const timer = setTimeout(loadSubjects, 200);
    return () => clearTimeout(timer);
  }, [loadSubjects]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError("");
    setModalOpen(true);
  };

  const openEdit = (subject) => {
    setEditing(subject);
    setForm({
      name: subject.name,
      code: subject.code,
      description: subject.description || "",
    });
    setFormError("");
    setModalOpen(true);
  };

  const handleSave = async (event) => {
    event.preventDefault();
    setFormError("");
    setSaving(true);
    try {
      if (editing) {
        await apiRequest(`/api/subjects/${editing.id}`, { method: "PATCH", body: form });
        addToast("Subject updated.", "success");
      } else {
        await apiRequest("/api/subjects", { method: "POST", body: form });
        addToast("Subject created.", "success");
      }
      setModalOpen(false);
      loadSubjects();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (subject) => {
    if (!window.confirm(`Delete subject "${subject.name}"?`)) return;
    try {
      await apiRequest(`/api/subjects/${subject.id}`, { method: "DELETE" });
      addToast("Subject deleted.", "success");
      loadSubjects();
    } catch (err) {
      addToast(err.message, "error");
    }
  };

  const canModify = (subject) =>
    user?.role === "admin" || String(subject.createdBy) === String(user?.id);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Subjects</h1>
          <p>Organize questions and quizzes by course subject.</p>
        </div>
        {isStaff && (
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <Plus size={16} />
            New Subject
          </button>
        )}
      </div>

      <div className="card">
        <div className="toolbar">
          <div className="search-box">
            <Search size={16} />
            <input
              className="input"
              placeholder="Search by name, code, or description..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {loading ? (
          <div className="loading-center">
            <div className="spinner" />
          </div>
        ) : subjects.length === 0 ? (
          <div className="empty-state">
            <BookOpen size={30} />
            <h3>No subjects found</h3>
            <p>{isStaff ? "Create a subject to start adding questions." : "No subjects added yet."}</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Name</th>
                  <th>Description</th>
                  {isStaff && <th style={{ width: 110 }}>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {subjects.map((subject) => (
                  <tr key={subject.id}>
                    <td>
                      <span className="badge badge-indigo">{subject.code}</span>
                    </td>
                    <td style={{ fontWeight: 600 }}>{subject.name}</td>
                    <td style={{ color: "var(--text-secondary)" }}>{subject.description || "—"}</td>
                    {isStaff && (
                      <td>
                        {canModify(subject) ? (
                          <div className="actions-row">
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon"
                              onClick={() => openEdit(subject)}
                              title="Edit"
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger-soft btn-icon"
                              onClick={() => handleDelete(subject)}
                              title="Delete"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        ) : (
                          <span className="helper-text">—</span>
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

      {modalOpen && (
        <Modal
          title={editing ? "Edit Subject" : "Create Subject"}
          onClose={() => setModalOpen(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
                Cancel
              </button>
              <button type="submit" form="subject-form" className="btn btn-primary" disabled={saving}>
                {saving ? "Saving..." : editing ? "Save Changes" : "Create Subject"}
              </button>
            </>
          }
        >
          {formError && (
            <div className="alert alert-error" style={{ marginBottom: 14 }}>
              {formError}
            </div>
          )}
          <form id="subject-form" className="form-stack" onSubmit={handleSave}>
            <div className="form-grid">
              <div className="field">
                <label>Subject Name</label>
                <input
                  className="input"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Data Structures"
                  required
                />
              </div>
              <div className="field">
                <label>Subject Code</label>
                <input
                  className="input"
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value })}
                  placeholder="CS201"
                  required
                />
              </div>
            </div>
            <div className="field">
              <label>Description</label>
              <textarea
                className="textarea"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Optional short description"
              />
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};

export default SubjectsPage;
