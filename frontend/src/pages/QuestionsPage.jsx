import React, { useCallback, useEffect, useState } from "react";
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  Upload,
  HelpCircle,
  ChevronLeft,
  ChevronRight,
  X,
} from "lucide-react";
import { apiRequest } from "../api";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import Badge from "../components/Badge";
import Modal from "../components/Modal";

const EMPTY_FORM = {
  subjectId: "",
  text: "",
  options: ["", "", "", ""],
  correctOption: "",
  difficulty: "easy",
  tags: "",
};

const QuestionsPage = () => {
  const { user } = useAuth();
  const { addToast } = useToast();

  const [subjects, setSubjects] = useState([]);
  const [questions, setQuestions] = useState([]);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);

  const [filters, setFilters] = useState({
    search: "",
    subject: "",
    difficulty: "",
    tag: "",
    sortBy: "createdAt",
    order: "desc",
    page: 1,
  });

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const [csvOpen, setCsvOpen] = useState(false);
  const [csvText, setCsvText] = useState("");
  const [csvImporting, setCsvImporting] = useState(false);
  const [csvReport, setCsvReport] = useState(null);
  const [csvError, setCsvError] = useState("");

  useEffect(() => {
    apiRequest("/api/subjects?limit=100")
      .then((res) => setSubjects(res.data || []))
      .catch(() => {});
  }, []);

  const loadQuestions = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(filters.page),
        limit: "10",
        sortBy: filters.sortBy,
        order: filters.order,
      });
      if (filters.search.trim()) qs.set("search", filters.search.trim());
      if (filters.subject) qs.set("subject", filters.subject);
      if (filters.difficulty) qs.set("difficulty", filters.difficulty);
      if (filters.tag.trim()) qs.set("tag", filters.tag.trim());

      const res = await apiRequest(`/api/questions?${qs.toString()}`);
      setQuestions(res.data || []);
      setMeta(res.meta || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      addToast(err.message, "error");
    } finally {
      setLoading(false);
    }
  }, [filters, addToast]);

  useEffect(() => {
    const timer = setTimeout(loadQuestions, 200);
    return () => clearTimeout(timer);
  }, [loadQuestions]);

  const updateFilter = (key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value, page: key === "page" ? value : 1 }));
  };

  const openCreate = () => {
    setEditing(null);
    setForm({
      ...EMPTY_FORM,
      subjectId: subjects[0]?.id ? String(subjects[0].id) : "",
    });
    setFormError("");
    setModalOpen(true);
  };

  const openEdit = (q) => {
    setEditing(q);
    setForm({
      subjectId: String(q.subjectId),
      text: q.text,
      options: q.options.length >= 2 ? [...q.options] : ["", ""],
      correctOption: q.correctOption,
      difficulty: q.difficulty,
      tags: (q.tags || []).join(", "),
    });
    setFormError("");
    setModalOpen(true);
  };

  const handleOptionChange = (index, value) => {
    setForm((prev) => {
      const next = [...prev.options];
      const oldVal = next[index];
      next[index] = value;
      return {
        ...prev,
        options: next,
        correctOption: prev.correctOption === oldVal ? value : prev.correctOption,
      };
    });
  };

  const addOption = () => setForm((prev) => ({ ...prev, options: [...prev.options, ""] }));
  const removeOption = (index) => {
    setForm((prev) => {
      const removed = prev.options[index];
      const next = prev.options.filter((_, i) => i !== index);
      return {
        ...prev,
        options: next,
        correctOption: prev.correctOption === removed ? "" : prev.correctOption,
      };
    });
  };

  const handleSave = async (event) => {
    event.preventDefault();
    setFormError("");
    const cleanedOptions = form.options.map((o) => o.trim()).filter(Boolean);
    if (cleanedOptions.length < 2) {
      setFormError("Provide at least 2 non-empty options.");
      return;
    }
    if (!cleanedOptions.includes(form.correctOption.trim())) {
      setFormError("Select a valid correct option matching one of the choices.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        subjectId: form.subjectId,
        text: form.text.trim(),
        options: cleanedOptions,
        correctOption: form.correctOption.trim(),
        difficulty: form.difficulty,
        tags: form.tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
      };
      if (editing) {
        await apiRequest(`/api/questions/${editing.id}`, { method: "PATCH", body: payload });
        addToast("Question updated.", "success");
      } else {
        await apiRequest("/api/questions", { method: "POST", body: payload });
        addToast("Question added to bank.", "success");
      }
      setModalOpen(false);
      loadQuestions();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (q) => {
    if (!window.confirm("Delete this question from the bank?")) return;
    try {
      await apiRequest(`/api/questions/${q.id}`, { method: "DELETE" });
      addToast("Question deleted.", "success");
      loadQuestions();
    } catch (err) {
      addToast(err.message, "error");
    }
  };

  const handleCsvFile = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setCsvText(String(reader.result || ""));
    reader.readAsText(file);
  };

  const handleCsvImport = async () => {
    setCsvError("");
    setCsvReport(null);
    if (!csvText.trim()) {
      setCsvError("Upload a CSV file or paste CSV rows first.");
      return;
    }
    setCsvImporting(true);
    try {
      const res = await apiRequest("/api/questions/import", {
        method: "POST",
        body: csvText,
        isCsv: true,
      });
      setCsvReport(res.data);
      addToast(res.message, "success");
      loadQuestions();
    } catch (err) {
      setCsvError(err.message);
    } finally {
      setCsvImporting(false);
    }
  };

  const canModify = (q) => user?.role === "admin" || String(q.createdBy) === String(user?.id);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Question Bank</h1>
          <p>{meta.total} question(s) · Search, filter, sort by difficulty, or import via CSV.</p>
        </div>
        <div className="actions-row">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setCsvReport(null);
              setCsvError("");
              setCsvText("");
              setCsvOpen(true);
            }}
          >
            <Upload size={16} />
            Import CSV
          </button>
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <Plus size={16} />
            New Question
          </button>
        </div>
      </div>

      <div className="card">
        <div className="toolbar">
          <div className="search-box">
            <Search size={16} />
            <input
              className="input"
              placeholder="Search question text, option, or tag..."
              value={filters.search}
              onChange={(e) => updateFilter("search", e.target.value)}
            />
          </div>
          <select
            className="select"
            value={filters.subject}
            onChange={(e) => updateFilter("subject", e.target.value)}
          >
            <option value="">All subjects</option>
            {subjects.map((sub) => (
              <option key={sub.id} value={sub.id}>
                {sub.code} — {sub.name}
              </option>
            ))}
          </select>
          <select
            className="select"
            value={filters.difficulty}
            onChange={(e) => updateFilter("difficulty", e.target.value)}
          >
            <option value="">All difficulties</option>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </select>
          <input
            className="input"
            style={{ width: 130 }}
            placeholder="Tag filter"
            value={filters.tag}
            onChange={(e) => updateFilter("tag", e.target.value)}
          />
          <select
            className="select"
            value={filters.sortBy}
            onChange={(e) => updateFilter("sortBy", e.target.value)}
          >
            <option value="createdAt">Sort: Recent</option>
            <option value="difficulty">Sort: Difficulty</option>
            <option value="usageCount">Sort: Usage</option>
          </select>
          <select
            className="select"
            style={{ minWidth: 90 }}
            value={filters.order}
            onChange={(e) => updateFilter("order", e.target.value)}
          >
            <option value="asc">Asc</option>
            <option value="desc">Desc</option>
          </select>
        </div>

        {loading ? (
          <div className="loading-center">
            <div className="spinner" />
          </div>
        ) : questions.length === 0 ? (
          <div className="empty-state">
            <HelpCircle size={30} />
            <h3>No questions match</h3>
            <p>Add a question manually or import a CSV batch.</p>
          </div>
        ) : (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Question</th>
                    <th>Subject</th>
                    <th>Difficulty</th>
                    <th>Tags</th>
                    <th>Usage</th>
                    <th style={{ width: 100 }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {questions.map((q) => (
                    <tr key={q.id}>
                      <td style={{ maxWidth: 380 }}>
                        <div style={{ fontWeight: 500 }}>{q.text}</div>
                        <div className="helper-text" style={{ marginTop: 2 }}>
                          Answer: <strong style={{ color: "var(--success)" }}>{q.correctOption}</strong>{" "}
                          · {q.options.length} options
                        </div>
                      </td>
                      <td>
                        <span className="badge badge-indigo">{q.subject?.code || "—"}</span>
                      </td>
                      <td><Badge value={q.difficulty} /></td>
                      <td>
                        <div className="tag-list">
                          {(q.tags || []).length > 0
                            ? q.tags.map((tag) => (
                                <span className="tag" key={tag}>
                                  {tag}
                                </span>
                              ))
                            : "—"}
                        </div>
                      </td>
                      <td>{q.usageCount}</td>
                      <td>
                        {canModify(q) ? (
                          <div className="actions-row">
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon"
                              onClick={() => openEdit(q)}
                              title="Edit"
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger-soft btn-icon"
                              onClick={() => handleDelete(q)}
                              title="Delete"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pagination">
              <span>
                Page {meta.page} of {meta.totalPages} ({meta.total} total)
              </span>
              <div className="actions-row">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={meta.page <= 1}
                  onClick={() => updateFilter("page", meta.page - 1)}
                >
                  <ChevronLeft size={14} /> Prev
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={meta.page >= meta.totalPages}
                  onClick={() => updateFilter("page", meta.page + 1)}
                >
                  Next <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {modalOpen && (
        <Modal
          large
          title={editing ? "Edit Question" : "New Question"}
          onClose={() => setModalOpen(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
                Cancel
              </button>
              <button type="submit" form="question-form" className="btn btn-primary" disabled={saving}>
                {saving ? "Saving..." : editing ? "Save Changes" : "Add Question"}
              </button>
            </>
          }
        >
          {formError && (
            <div className="alert alert-error" style={{ marginBottom: 14 }}>
              {formError}
            </div>
          )}
          <form id="question-form" className="form-stack" onSubmit={handleSave}>
            <div className="form-grid">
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
                <label>Difficulty</label>
                <select
                  className="select"
                  value={form.difficulty}
                  onChange={(e) => setForm({ ...form, difficulty: e.target.value })}
                >
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </select>
              </div>
            </div>

            <div className="field">
              <label>Question Text</label>
              <textarea
                className="textarea"
                value={form.text}
                onChange={(e) => setForm({ ...form, text: e.target.value })}
                placeholder="Write a clear multiple-choice question..."
                required
              />
            </div>

            <div className="field">
              <label>Options (select the radio button for the correct answer)</label>
              <div className="form-stack" style={{ gap: 8 }}>
                {form.options.map((opt, idx) => (
                  <div key={idx} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <input
                      type="radio"
                      name="correctOption"
                      checked={opt.trim() !== "" && form.correctOption === opt}
                      onChange={() => setForm({ ...form, correctOption: opt })}
                      title="Mark as correct option"
                    />
                    <input
                      className="input"
                      value={opt}
                      placeholder={`Option ${idx + 1}`}
                      onChange={(e) => handleOptionChange(idx, e.target.value)}
                    />
                    {form.options.length > 2 && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        onClick={() => removeOption(idx)}
                        title="Remove option"
                      >
                        <X size={15} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <div style={{ marginTop: 6 }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={addOption}>
                  <Plus size={14} /> Add Option
                </button>
              </div>
            </div>

            <div className="field">
              <label>Tags (comma-separated)</label>
              <input
                className="input"
                value={form.tags}
                onChange={(e) => setForm({ ...form, tags: e.target.value })}
                placeholder="arrays, sorting, fundamentals"
              />
            </div>
          </form>
        </Modal>
      )}

      {csvOpen && (
        <Modal
          large
          title="Import Questions from CSV"
          onClose={() => setCsvOpen(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setCsvOpen(false)}>
                Close
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleCsvImport}
                disabled={csvImporting}
              >
                {csvImporting ? "Importing..." : "Stream Import"}
              </button>
            </>
          }
        >
          <div className="form-stack">
            <div className="alert alert-info">
              <span>
                Required headers:{" "}
                <code>text,subjectCode,difficulty,options,correctOption</code> (optional:{" "}
                <code>tags</code>). Separate options with <code>|</code>.
              </span>
            </div>

            {csvError && <div className="alert alert-error">{csvError}</div>}

            <div className="field">
              <label>Upload .csv file</label>
              <input type="file" accept=".csv,text/csv" onChange={handleCsvFile} />
            </div>

            <div className="field">
              <label>Or paste CSV content</label>
              <textarea
                className="textarea"
                style={{ minHeight: 140, fontFamily: "monospace", fontSize: 12.5 }}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                placeholder={'text,subjectCode,difficulty,options,correctOption,tags\n"What is 2+2?",CS101,easy,"2|3|4|5","4","math"'}
              />
            </div>

            {csvReport && (
              <div className="card" style={{ background: "var(--surface-muted)" }}>
                <div className="card-body">
                  <div className="actions-row" style={{ marginBottom: 10 }}>
                    <Badge value="pass" label={`Imported: ${csvReport.importedCount}`} />
                    <Badge
                      value={csvReport.rejectedCount > 0 ? "fail" : "active"}
                      label={`Rejected: ${csvReport.rejectedCount}`}
                    />
                  </div>
                  {csvReport.errors?.length > 0 && (
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Row</th>
                            <th>Reason</th>
                          </tr>
                        </thead>
                        <tbody>
                          {csvReport.errors.map((err, i) => (
                            <tr key={i}>
                              <td>{err.rowNumber}</td>
                              <td style={{ color: "var(--danger)" }}>{err.reason}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
};

export default QuestionsPage;
