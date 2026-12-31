import React, { useCallback, useEffect, useState } from "react";
import { Plus, Search, Pencil, Trash2, Users } from "lucide-react";
import { apiRequest } from "../api";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import Badge from "../components/Badge";
import Modal from "../components/Modal";

const EMPTY_FORM = {
  name: "",
  email: "",
  password: "",
  role: "student",
  isActive: true,
};

const UsersPage = () => {
  const { user: currentUser } = useAuth();
  const { addToast } = useToast();

  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ limit: "100" });
      if (search.trim()) qs.set("search", search.trim());
      if (roleFilter) qs.set("role", roleFilter);
      const res = await apiRequest(`/api/users?${qs.toString()}`);
      setUsers(res.data || []);
    } catch (err) {
      addToast(err.message, "error");
    } finally {
      setLoading(false);
    }
  }, [search, roleFilter, addToast]);

  useEffect(() => {
    const timer = setTimeout(loadUsers, 200);
    return () => clearTimeout(timer);
  }, [loadUsers]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError("");
    setModalOpen(true);
  };

  const openEdit = (u) => {
    setEditing(u);
    setForm({
      name: u.name,
      email: u.email,
      password: "",
      role: u.role,
      isActive: Boolean(u.isActive),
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
        const payload = {
          name: form.name.trim(),
          email: form.email.trim(),
          role: form.role,
          isActive: form.isActive,
        };
        if (form.password.trim()) payload.password = form.password.trim();
        await apiRequest(`/api/users/${editing.id}`, { method: "PATCH", body: payload });
        addToast("User updated.", "success");
      } else {
        await apiRequest("/api/users", {
          method: "POST",
          body: {
            name: form.name.trim(),
            email: form.email.trim(),
            password: form.password,
            role: form.role,
          },
        });
        addToast("User created.", "success");
      }
      setModalOpen(false);
      loadUsers();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (u) => {
    if (!window.confirm(`Delete user "${u.name}" (${u.email})?`)) return;
    try {
      await apiRequest(`/api/users/${u.id}`, { method: "DELETE" });
      addToast("User deleted.", "success");
      loadUsers();
    } catch (err) {
      addToast(err.message, "error");
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>User Management</h1>
          <p>Create accounts and manage roles or active status.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openCreate}>
          <Plus size={16} />
          New User
        </button>
      </div>

      <div className="card">
        <div className="toolbar">
          <div className="search-box">
            <Search size={16} />
            <input
              className="input"
              placeholder="Search by name or email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            className="select"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
          >
            <option value="">All roles</option>
            <option value="admin">Admin</option>
            <option value="instructor">Instructor</option>
            <option value="student">Student</option>
          </select>
        </div>

        {loading ? (
          <div className="loading-center">
            <div className="spinner" />
          </div>
        ) : users.length === 0 ? (
          <div className="empty-state">
            <Users size={30} />
            <h3>No users found</h3>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th style={{ width: 110 }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td style={{ fontWeight: 600 }}>{u.name}</td>
                    <td>{u.email}</td>
                    <td><Badge value={u.role} /></td>
                    <td><Badge value={u.isActive ? "active" : "inactive"} /></td>
                    <td>
                      <div className="actions-row">
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          onClick={() => openEdit(u)}
                          title="Edit"
                        >
                          <Pencil size={15} />
                        </button>
                        {String(u.id) !== String(currentUser?.id) && (
                          <button
                            type="button"
                            className="btn btn-danger-soft btn-icon"
                            onClick={() => handleDelete(u)}
                            title="Delete"
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalOpen && (
        <Modal
          title={editing ? "Edit User" : "Create User"}
          onClose={() => setModalOpen(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
                Cancel
              </button>
              <button type="submit" form="user-form" className="btn btn-primary" disabled={saving}>
                {saving ? "Saving..." : editing ? "Save Changes" : "Create User"}
              </button>
            </>
          }
        >
          {formError && (
            <div className="alert alert-error" style={{ marginBottom: 14 }}>
              {formError}
            </div>
          )}
          <form id="user-form" className="form-stack" onSubmit={handleSave}>
            <div className="field">
              <label>Full Name</label>
              <input
                className="input"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
              />
            </div>
            <div className="field">
              <label>Email</label>
              <input
                className="input"
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                required
              />
            </div>
            <div className="field">
              <label>{editing ? "New Password (optional)" : "Password"}</label>
              <input
                className="input"
                type="password"
                minLength={8}
                placeholder="At least 8 characters"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                required={!editing}
              />
            </div>
            <div className="form-grid">
              <div className="field">
                <label>Role</label>
                <select
                  className="select"
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value })}
                >
                  <option value="student">Student</option>
                  <option value="instructor">Instructor</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              {editing && (
                <div className="field">
                  <label>Account Status</label>
                  <select
                    className="select"
                    value={form.isActive ? "true" : "false"}
                    onChange={(e) => setForm({ ...form, isActive: e.target.value === "true" })}
                  >
                    <option value="true">Active</option>
                    <option value="false">Inactive</option>
                  </select>
                </div>
              )}
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};

export default UsersPage;
