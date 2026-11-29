import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch, downloadProtectedFile, fetchProtectedBlobUrl, uploadFile } from '../api.ts';
import type { AuthUser, PermissionMatrix } from '../types.ts';

const ENTRY_TYPES = ['Book', 'Article', 'Course', 'Data & Standards', 'Video / Link'] as const;
const COURSE_CATEGORIES = [
  'Quality Management',
  'Blown Film',
  'Bag Making',
  'Laboratory Testing',
  'Food Safety & ISO',
  'Packaging Engineering',
  'General',
];

function isSafeExternalUrl(raw?: string | null): boolean {
  if (!raw) return false;
  return /^https?:\/\/.+/i.test(raw.trim());
}

export function CoursesModule({
  permissions,
  currentUser,
}: {
  permissions: PermissionMatrix;
  currentUser: AuthUser;
}) {
  const [items, setItems] = useState<any[]>([]);
  const [typeFilter, setTypeFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [showEditor, setShowEditor] = useState(false);
  const [editingItem, setEditingItem] = useState<any | null>(null);
  const [previewItem, setPreviewItem] = useState<any | null>(null);
  const [blobPreviewUrl, setBlobPreviewUrl] = useState<string | null>(null);
  const [blobContentType, setBlobContentType] = useState<string>('');
  const [blobLoading, setBlobLoading] = useState(false);

  const [form, setForm] = useState({
    title: '',
    entry_type: 'Article' as string,
    category: 'Quality Management',
    author: currentUser.full_name || '',
    summary: '',
    content_body: '',
    external_url: '',
    file_path: '',
    file_name: '',
    tags: '',
  });

  async function loadCourses() {
    try {
      const data = await apiFetch<any[]>('/api/courses');
      setItems(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load courses & library items');
    }
  }

  useEffect(() => {
    loadCourses();
  }, []);

  useEffect(() => {
    let active = true;
    let currentObjUrl: string | null = null;
    if (!previewItem?.file_path) {
      setBlobPreviewUrl(null);
      setBlobContentType('');
      return;
    }
    setBlobLoading(true);
    fetchProtectedBlobUrl(previewItem.file_path)
      .then(({ url, contentType }) => {
        if (!active) {
          URL.revokeObjectURL(url);
          return;
        }
        currentObjUrl = url;
        setBlobPreviewUrl(url);
        setBlobContentType(contentType);
      })
      .catch(() => {
        if (active) setBlobPreviewUrl(null);
      })
      .finally(() => {
        if (active) setBlobLoading(false);
      });

    return () => {
      active = false;
      if (currentObjUrl) URL.revokeObjectURL(currentObjUrl);
    };
  }, [previewItem]);

  function openNewModal() {
    setEditingItem(null);
    setForm({
      title: '',
      entry_type: 'Book',
      category: 'Quality Management',
      author: currentUser.full_name || '',
      summary: '',
      content_body: '',
      external_url: '',
      file_path: '',
      file_name: '',
      tags: '',
    });
    setShowEditor(true);
  }

  function openEditModal(item: any) {
    setEditingItem(item);
    setForm({
      title: item.title || '',
      entry_type: item.entry_type || 'Article',
      category: item.category || 'Quality Management',
      author: item.author || '',
      summary: item.summary || '',
      content_body: item.content_body || '',
      external_url: item.external_url || '',
      file_path: item.file_path || '',
      file_name: item.file_name || '',
      tags: item.tags || '',
    });
    setShowEditor(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (form.external_url.trim() && !isSafeExternalUrl(form.external_url)) {
      setError('External reference links must begin with http:// or https://');
      return;
    }
    try {
      if (editingItem) {
        await apiFetch(`/api/courses/${editingItem.id}`, {
          method: 'PUT',
          body: JSON.stringify(form),
        });
      } else {
        await apiFetch('/api/courses', {
          method: 'POST',
          body: JSON.stringify(form),
        });
      }
      setShowEditor(false);
      await loadCourses();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save entry');
    }
  }

  async function handleDelete(item: any) {
    setError(null);
    try {
      await apiFetch(`/api/courses/${item.id}`, { method: 'DELETE' });
      if (previewItem?.id === item.id) setPreviewItem(null);
      await loadCourses();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Delete failed');
    }
  }

  const filtered = items.filter((item) => {
    if (typeFilter && item.entry_type !== typeFilter) return false;
    if (categoryFilter && item.category !== categoryFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        (item.title || '').toLowerCase().includes(q) ||
        (item.summary || '').toLowerCase().includes(q) ||
        (item.author || '').toLowerCase().includes(q) ||
        (item.tags || '').toLowerCase().includes(q) ||
        (item.category || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Courses &amp; QC Knowledge Center</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Shared educational repository for GoodSeal personnel — contribute books, technical articles, courses, ISO references, and packaging engineering guides.
          </p>
        </div>
        {permissions.courses.create && (
          <button
            type="button"
            onClick={openNewModal}
            className="px-4 py-2 text-xs font-medium bg-[#0F1E36] text-white rounded-lg hover:bg-[#172c4d] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add Book / Article / Course</span>
          </button>
        )}
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{error}</div>}

      {/* Type, Category & Search Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setTypeFilter('')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              !typeFilter ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            All ({items.length})
          </button>
          {ENTRY_TYPES.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                typeFilter === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, author, tags..."
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg w-56"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">All Topics</option>
            {COURSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Cards Grid */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-12 text-center text-xs text-slate-500">
          No books, articles, or courses found. Click &ldquo;Add Book / Article / Course&rdquo; to publish educational material for your team.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((item) => {
            const canEdit = permissions.courses.edit || item.created_by === currentUser.full_name;
            return (
              <div
                key={item.id}
                className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4 hover:border-slate-300 transition-colors"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono-tabular font-semibold uppercase tracking-wide text-[#165C63]">
                      {item.entry_type} · {item.category}
                    </span>
                    <span className="font-mono-tabular text-slate-400">
                      {(item.updated_at || item.created_at || '').slice(0, 10)}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 leading-snug">{item.title}</h3>
                  {item.summary && <p className="text-xs text-slate-600 line-clamp-3">{item.summary}</p>}
                  <div className="text-[11px] text-slate-500">
                    Author / Contributor: <strong className="text-slate-700">{item.author || item.created_by}</strong>
                  </div>
                  {item.tags && (
                    <div className="text-[11px] font-mono-tabular text-slate-400 truncate">Tags: {item.tags}</div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setPreviewItem(item)}
                      className="text-[#0F1E36] font-semibold hover:underline inline-flex items-center gap-1"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Read / Open</span>
                    </button>
                    {item.file_path && (
                      <button
                        type="button"
                        onClick={() => downloadProtectedFile(item.file_path, item.file_name)}
                        className="text-sky-700 hover:underline inline-flex items-center gap-1"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download</span>
                      </button>
                    )}
                    {isSafeExternalUrl(item.external_url) && (
                      <a
                        href={item.external_url.trim()}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#165C63] hover:underline inline-flex items-center gap-1"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Link</span>
                      </a>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        className="text-slate-500 hover:text-slate-900"
                        title="Edit Entry"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {permissions.courses.delete && (
                      <button
                        type="button"
                        onClick={() => handleDelete(item)}
                        className="text-slate-400 hover:text-red-700"
                        title="Delete Entry"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Reader / Preview Modal */}
      {previewItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-4xl w-full max-h-[92vh] flex flex-col p-6 space-y-4">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-3">
              <div>
                <div className="text-xs font-mono-tabular font-semibold text-[#165C63]">
                  {previewItem.entry_type} · {previewItem.category}
                </div>
                <h3 className="text-lg font-bold text-slate-900 mt-0.5">{previewItem.title}</h3>
                <div className="text-xs text-slate-500 mt-0.5">
                  By {previewItem.author || previewItem.created_by}
                  {previewItem.tags ? ` · ${previewItem.tags}` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 space-y-4 text-xs">
              {previewItem.summary && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 font-medium">
                  {previewItem.summary}
                </div>
              )}

              {previewItem.content_body && (
                <div className="prose prose-sm max-w-none text-slate-800 whitespace-pre-wrap leading-relaxed bg-white border border-slate-200 rounded-lg p-4">
                  {previewItem.content_body}
                </div>
              )}

              {isSafeExternalUrl(previewItem.external_url) && (
                <div className="p-3 bg-teal-50/60 border border-[#165C63]/30 rounded-lg flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[#0F1E36]">
                    <BookOpen className="w-4 h-4 text-[#165C63]" />
                    <span className="truncate font-mono-tabular">{previewItem.external_url}</span>
                  </div>
                  <a
                    href={previewItem.external_url.trim()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 bg-[#165C63] text-white rounded-md inline-flex items-center gap-1 shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open External Resource</span>
                  </a>
                </div>
              )}

              {previewItem.file_path && (
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <span className="font-semibold text-slate-800 inline-flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-[#165C63]" />
                      <span>{previewItem.file_name || 'Attached Document'}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => downloadProtectedFile(previewItem.file_path, previewItem.file_name)}
                      className="text-sky-700 hover:underline inline-flex items-center gap-1 font-medium"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download File</span>
                    </button>
                  </div>
                  {blobLoading ? (
                    <div className="p-8 text-center text-slate-500">Loading document preview...</div>
                  ) : blobPreviewUrl && blobContentType.includes('pdf') ? (
                    <iframe src={blobPreviewUrl} title={previewItem.title} className="w-full h-[460px] border-0" />
                  ) : blobPreviewUrl && blobContentType.startsWith('image/') ? (
                    <div className="p-4 flex justify-center bg-slate-50">
                      <img src={blobPreviewUrl} alt={previewItem.title} className="max-h-[420px] object-contain" />
                    </div>
                  ) : (
                    <div className="p-6 text-center text-slate-500">
                      Preview not supported inline for this file format. Use the Download button above to open locally.
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Modal */}
      {showEditor && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 mb-4">
              <h3 className="text-base font-bold text-slate-900">
                {editingItem ? 'Edit Educational Resource' : 'Publish Book, Article, Course or Reference Data'}
              </h3>
              <button type="button" onClick={() => setShowEditor(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Title *</label>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. Blown Film Co-Extrusion & COF Control Handbook"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Resource Type *</label>
                  <select
                    value={form.entry_type}
                    onChange={(e) => setForm({ ...form, entry_type: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {ENTRY_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Topic Category *</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {COURSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Author / Source</label>
                  <input
                    value={form.author}
                    onChange={(e) => setForm({ ...form, author: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Summary / Learning Objectives</label>
                <textarea
                  rows={2}
                  value={form.summary}
                  onChange={(e) => setForm({ ...form, summary: e.target.value })}
                  placeholder="Brief overview of what this book, article, or training covers..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Full Article / Study Notes / Reference Data</label>
                <textarea
                  rows={6}
                  value={form.content_body}
                  onChange={(e) => setForm({ ...form, content_body: e.target.value })}
                  placeholder="Write technical notes, key formulas, SOP highlights, or educational guidelines..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-sans"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">External Reference URL (Optional)</label>
                  <input
                    type="url"
                    value={form.external_url}
                    onChange={(e) => setForm({ ...form, external_url: e.target.value })}
                    placeholder="https://..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Tags (comma-separated)</label>
                  <input
                    value={form.tags}
                    onChange={(e) => setForm({ ...form, tags: e.target.value })}
                    placeholder="SPC, ASTM F88, EVOH, Hygiene"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 border border-slate-300 rounded-lg cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{form.file_name || 'Upload Book / PDF / Presentation / Data Sheet'}</span>
                  <input
                    type="file"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        const up = await uploadFile(f);
                        setForm({ ...form, file_path: up.file_path, file_name: up.file_name });
                      }
                    }}
                    className="hidden"
                  />
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowEditor(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg"
                >
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 bg-[#0F1E36] text-white rounded-lg">
                  {editingItem ? 'Save Changes' : 'Publish to Courses'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
