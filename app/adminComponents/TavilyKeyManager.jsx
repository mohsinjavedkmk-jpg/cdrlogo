"use client";

import { useState, useEffect, useCallback } from "react";
import { Key, Plus, Trash2, Check, X, Eye, EyeOff, Loader2, Save } from "lucide-react";

const API = "/api/admin/tavily-keys";

export default function TavilyKeyManager({ dark }) {
  const [keys, setKeys] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [newLabel, setNewLabel] = useState("");
  const [newKey, setNewKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editLabel, setEditLabel] = useState("");
  const [editKey, setEditKey] = useState("");
  const [showEditKey, setShowEditKey] = useState(false);
  const [saving, setSaving] = useState(false);

  const bg = dark ? "#0f1117" : "#ffffff";
  const text = dark ? "#e2e8f0" : "#1e293b";
  const muted = dark ? "#64748b" : "#94a3b8";
  const border = dark ? "#1e2535" : "#e2e8f0";
  const cardBg = dark ? "#131720" : "#f8fafc";

  const fetchKeys = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(API);
      if (!res.ok) throw new Error("Failed to fetch keys");
      const data = await res.json();
      setKeys(Array.isArray(data) ? data : []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchKeys();
  }, [fetchKeys]);

  const handleAdd = async () => {
    if (!newKey.trim()) return;
    setAdding(true);
    setError("");
    try {
      const res = await fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: newLabel.trim(), key: newKey.trim(), setActive: keys.length === 0 }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || "Failed to add key");
      }
      setNewLabel("");
      setNewKey("");
      await fetchKeys();
    } catch (e) {
      setError(e.message);
    } finally {
      setAdding(false);
    }
  };

  const handleActivate = async (id) => {
    setError("");
    try {
      const res = await fetch(API, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, isActive: true }),
      });
      if (!res.ok) throw new Error("Failed to activate");
      await fetchKeys();
    } catch (e) {
      setError(e.message);
    }
  };

  const handleDelete = async (id) => {
    if (!confirm("Delete this API key?")) return;
    setError("");
    try {
      const res = await fetch(API, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!res.ok) throw new Error("Failed to delete");
      await fetchKeys();
    } catch (e) {
      setError(e.message);
    }
  };

  const startEdit = (k) => {
    setEditingId(k.id);
    setEditLabel(k.label);
    setEditKey("");
    setShowEditKey(false);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditLabel("");
    setEditKey("");
  };

  const handleSaveEdit = async (id) => {
    setSaving(true);
    setError("");
    try {
      const body = { id, label: editLabel.trim() };
      if (editKey.trim()) body.key = editKey.trim();
      const res = await fetch(API, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || "Failed to save");
      }
      cancelEdit();
      await fetchKeys();
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const inputStyle = {
    width: "100%",
    padding: "10px 14px",
    borderRadius: 10,
    border: `1px solid ${border}`,
    background: dark ? "#0f1117" : "#FFFFFF",
    color: text,
    fontSize: 14,
    fontFamily: "'DM Sans', sans-serif",
    outline: "none",
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
        <Key size={16} style={{ color: "#22c55e" }} />
        <span style={{ fontSize: 13, fontWeight: 700, color: text }}>Tavily API Key Management</span>
      </div>

      {error && (
        <div style={{ padding: "10px 14px", borderRadius: 10, background: "#ef444415", border: "1px solid #ef444430", color: "#ef4444", fontSize: 13 }}>
          {error}
        </div>
      )}

      {/* Add new key */}
      <div style={{ background: cardBg, border: `1px solid ${border}`, borderRadius: 12, padding: "16px 20px" }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: muted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 10 }}>
          Add New Key
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <input
            type="text"
            placeholder="Label (optional, e.g. Account 1)"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            style={inputStyle}
          />
          <div style={{ position: "relative" }}>
            <input
              type={showKey ? "text" : "password"}
              placeholder="Tavily API Key"
              value={newKey}
              onChange={(e) => setNewKey(e.target.value)}
              style={{ ...inputStyle, paddingRight: 40 }}
            />
            <button
              onClick={() => setShowKey(!showKey)}
              style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: muted }}
            >
              {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          <button
            onClick={handleAdd}
            disabled={adding || !newKey.trim()}
            style={{
              padding: "10px 20px", borderRadius: 10, border: "none", cursor: adding || !newKey.trim() ? "not-allowed" : "pointer",
              background: adding || !newKey.trim() ? "#334155" : "#22c55e", color: "#fff", fontSize: 13, fontWeight: 700,
              display: "flex", alignItems: "center", gap: 6, alignSelf: "flex-start",
            }}
          >
            {adding ? <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} /> : <Plus size={14} />}
            {adding ? "Adding..." : "Add Key"}
          </button>
        </div>
      </div>

      {/* Key list */}
      <div style={{ background: cardBg, border: `1px solid ${border}`, borderRadius: 12, padding: "16px 20px" }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: muted, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 10 }}>
          Saved Keys ({keys.length})
        </div>
        {loading ? (
          <div style={{ color: muted, fontSize: 13, padding: "20px 0", textAlign: "center" }}>Loading...</div>
        ) : keys.length === 0 ? (
          <div style={{ color: muted, fontSize: 13, padding: "20px 0", textAlign: "center" }}>No keys saved yet.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {keys.map((k) => (
              <div key={k.id} style={{
                background: dark ? "#0f1117" : "#ffffff",
                border: `1px solid ${k.isActive ? "#22c55e" : border}`,
                borderRadius: 10, padding: "12px 16px",
                display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap",
              }}>
                {editingId === k.id ? (
                  <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8, minWidth: 200 }}>
                    <input
                      type="text"
                      placeholder="Label"
                      value={editLabel}
                      onChange={(e) => setEditLabel(e.target.value)}
                      style={inputStyle}
                    />
                    <div style={{ position: "relative" }}>
                      <input
                        type={showEditKey ? "text" : "password"}
                        placeholder="New key (leave blank to keep current)"
                        value={editKey}
                        onChange={(e) => setEditKey(e.target.value)}
                        style={{ ...inputStyle, paddingRight: 40 }}
                      />
                      <button
                        onClick={() => setShowEditKey(!showEditKey)}
                        style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: muted }}
                      >
                        {showEditKey ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                    <div style={{ display: "flex", gap: 8 }}>
                      <button
                        onClick={() => handleSaveEdit(k.id)}
                        disabled={saving}
                        style={{ padding: "8px 16px", borderRadius: 8, border: "none", cursor: saving ? "not-allowed" : "pointer", background: "#22c55e", color: "#fff", fontSize: 12, fontWeight: 700, display: "flex", alignItems: "center", gap: 4 }}
                      >
                        {saving ? <Loader2 size={12} style={{ animation: "spin 1s linear infinite" }} /> : <Save size={12} />}
                        Save
                      </button>
                      <button
                        onClick={cancelEdit}
                        style={{ padding: "8px 16px", borderRadius: 8, border: `1px solid ${border}`, cursor: "pointer", background: "transparent", color: text, fontSize: 12, fontWeight: 600 }}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: text, marginBottom: 2 }}>
                        {k.label || "Untitled"}
                        {k.isActive && (
                          <span style={{ marginLeft: 8, fontSize: 10, fontWeight: 700, color: "#22c55e", background: "#22c55e15", padding: "2px 8px", borderRadius: 4 }}>
                            ACTIVE
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 12, color: muted, fontFamily: "monospace" }}>{k.maskedKey}</div>
                    </div>
                    <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                      {!k.isActive && (
                        <button
                          onClick={() => handleActivate(k.id)}
                          title="Set as active"
                          style={{ padding: "6px 10px", borderRadius: 8, border: `1px solid ${border}`, cursor: "pointer", background: "transparent", color: "#22c55e", fontSize: 11, fontWeight: 600, display: "flex", alignItems: "center", gap: 4 }}
                        >
                          <Check size={12} /> Activate
                        </button>
                      )}
                      <button
                        onClick={() => startEdit(k)}
                        title="Edit"
                        style={{ padding: "6px 10px", borderRadius: 8, border: `1px solid ${border}`, cursor: "pointer", background: "transparent", color: text, fontSize: 11, fontWeight: 600 }}
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => handleDelete(k.id)}
                        title="Delete"
                        style={{ padding: "6px 10px", borderRadius: 8, border: `1px solid ${border}`, cursor: "pointer", background: "transparent", color: "#ef4444", fontSize: 11, fontWeight: 600, display: "flex", alignItems: "center", gap: 4 }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
