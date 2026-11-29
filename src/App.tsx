import { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  BookOpen,
  ClipboardCheck,
  FileBadge2,
  FileText,
  FileWarning,
  FlaskConical,
  FolderLock,
  Layers,
  LogOut,
  Menu,
  Package,
  PenTool,
  Search,
  Settings,
  ShieldCheck,
  TestTube2,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, setAuthToken, uploadFile } from './api.ts';
import { ProtectedImage } from './components/ProtectedImage.tsx';
import { AdminModule } from './components/AdminModule.tsx';
import { AnalyticsSpcModule } from './components/AnalyticsSpcModule.tsx';
import { CoaModule } from './components/CoaModule.tsx';
import { CoursesModule } from './components/CoursesModule.tsx';
import { CustomersModule } from './components/CustomersModule.tsx';
import { DashboardModule } from './components/DashboardModule.tsx';
import { DocumentsModule } from './components/DocumentsModule.tsx';
import { InspectionsModule } from './components/InspectionsModule.tsx';
import { LabModule } from './components/LabModule.tsx';
import { LoginView } from './components/LoginView.tsx';
import { NcrModule } from './components/NcrModule.tsx';
import { ProductsModule } from './components/ProductsModule.tsx';
import { QmsOperationsModule } from './components/QmsOperationsModule.tsx';
import { SamplesModule } from './components/SamplesModule.tsx';
import type { AuthUser, ModuleId, NotificationAlert, PermissionMatrix } from './types.ts';

interface NavItem {
  id: ModuleId;
  label: string;
  icon: any;
  permCheck: (p: PermissionMatrix) => boolean;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'QC Dashboard', icon: Activity, permCheck: (p) => p.dashboard.view },
  { id: 'products', label: 'Products & TDS', icon: Package, permCheck: (p) => p.products.view },
  { id: 'customers', label: 'Customer Specs', icon: Users, permCheck: (p) => p.customers.view },
  { id: 'inspections', label: 'Inspection Recorders', icon: ClipboardCheck, permCheck: (p) => p.inspections.view },
  { id: 'ncrs', label: 'NCR Management', icon: FileWarning, permCheck: (p) => p.ncrs.view },
  { id: 'samples', label: 'Sample Tracking', icon: TestTube2, permCheck: (p) => p.samples.view },
  { id: 'coas', label: 'COA Generator', icon: FileBadge2, permCheck: (p) => p.coas.view },
  { id: 'lab', label: 'Laboratory Testing', icon: FlaskConical, permCheck: (p) => p.lab.view },
  { id: 'documents', label: 'Document Library', icon: FolderLock, permCheck: (p) => p.documents.view },
  { id: 'courses', label: 'Courses', icon: BookOpen, permCheck: (p) => p.courses?.view ?? true },
  { id: 'analytics', label: 'SPC & Analytics', icon: BarChart3, permCheck: (p) => p.analytics.view },
  { id: 'qms', label: 'QMS & Traceability', icon: Layers, permCheck: (p) => p.qms.view },
  { id: 'admin', label: 'Admin & Permissions', icon: Settings, permCheck: (p) => p.admin.users || p.admin.permissions || p.admin.backup },
];

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [permissions, setPermissions] = useState<PermissionMatrix | null>(null);
  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [logoError, setLogoError] = useState(false);

  // Global search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);

  // Notification center
  const [notifications, setNotifications] = useState<NotificationAlert[]>([]);
  const [showNotifPanel, setShowNotifPanel] = useState(false);

  // Digital Signature Profile Modal
  const [showSigModal, setShowSigModal] = useState(false);
  const [sigSaving, setSigSaving] = useState(false);
  const [sigError, setSigError] = useState<string | null>(null);
  const [hasCanvasStroke, setHasCanvasStroke] = useState(false);
  const [sigDrawing, setSigDrawing] = useState(false);
  const sigCanvasRef = (node: HTMLCanvasElement | null) => {
    if (node && !(node as any).__initialized) {
      (node as any).__initialized = true;
      const ctx = node.getContext('2d');
      if (ctx) {
        ctx.strokeStyle = '#0F1E36';
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
      }
    }
  };

  useEffect(() => {
    if (!user) return;
    apiFetch<{ alerts: NotificationAlert[] }>('/api/notifications')
      .then((res) => setNotifications(res.alerts || []))
      .catch(() => {});
  }, [user, activeModule]);

  useEffect(() => {
    if (!user || !searchQuery.trim()) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(() => {
      apiFetch<{ results: any[] }>(`/api/search?q=${encodeURIComponent(searchQuery.trim())}`)
        .then((res) => {
          setSearchResults(res.results || []);
          setShowSearchDropdown(true);
        })
        .catch(() => {});
    }, 200);
    return () => clearTimeout(timer);
  }, [searchQuery, user]);

  function handleSignOut() {
    setAuthToken(null);
    setUser(null);
    setPermissions(null);
    setActiveModule('dashboard');
  }

  function getCanvasCoords(canvas: HTMLCanvasElement, e: React.PointerEvent<HTMLCanvasElement>) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function clearSigCanvas() {
    const canvas = document.getElementById('user-signature-canvas') as HTMLCanvasElement | null;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasCanvasStroke(false);
  }

  async function saveDrawnSignature() {
    const canvas = document.getElementById('user-signature-canvas') as HTMLCanvasElement | null;
    if (!canvas || !hasCanvasStroke) return;
    setSigSaving(true);
    setSigError(null);
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('Could not export signature drawing.');
      const file = new File([blob], `signature_${user?.employee_id || 'user'}.png`, { type: 'image/png' });
      const up = await uploadFile(file);
      const res = await apiFetch<{ user: AuthUser }>('/api/profile/signature', {
        method: 'PUT',
        body: JSON.stringify({ signature_path: up.file_path }),
      });
      setUser(res.user);
      setHasCanvasStroke(false);
      setShowSigModal(false);
    } catch (err: unknown) {
      setSigError(err instanceof Error ? err.message : 'Failed to save signature');
    } finally {
      setSigSaving(false);
    }
  }

  async function handleSignatureFileUpload(file: File) {
    setSigSaving(true);
    setSigError(null);
    try {
      const up = await uploadFile(file);
      const res = await apiFetch<{ user: AuthUser }>('/api/profile/signature', {
        method: 'PUT',
        body: JSON.stringify({ signature_path: up.file_path }),
      });
      setUser(res.user);
    } catch (err: unknown) {
      setSigError(err instanceof Error ? err.message : 'Failed to upload signature');
    } finally {
      setSigSaving(false);
    }
  }

  async function clearSavedSignature() {
    setSigSaving(true);
    setSigError(null);
    try {
      const res = await apiFetch<{ user: AuthUser }>('/api/profile/signature', {
        method: 'PUT',
        body: JSON.stringify({ signature_path: null }),
      });
      setUser(res.user);
      clearSigCanvas();
    } catch (err: unknown) {
      setSigError(err instanceof Error ? err.message : 'Failed to clear signature');
    } finally {
      setSigSaving(false);
    }
  }

  if (!user || !permissions) {
    return (
      <LoginView
        onAuthenticated={(u, p) => {
          setUser(u);
          setPermissions(p);
          setActiveModule('dashboard');
        }}
      />
    );
  }

  const visibleNav = NAV_ITEMS.filter((item) => item.permCheck(permissions));
  const currentNav = NAV_ITEMS.find((n) => n.id === activeModule);

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Mobile Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 lg:hidden no-print"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar Navigation */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-[#0F1E36] text-white flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 no-print ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-4 border-b border-slate-700/80 flex items-center justify-between gap-2">
          <div className="bg-white rounded-md px-2.5 py-1.5 flex items-center justify-center flex-1">
            {!logoError ? (
              <img
                src="/assets/aistudio/image_8b8954ba.png"
                alt="GoodSeal Packaging"
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="h-7 w-auto object-contain"
              />
            ) : (
              <span className="text-sm font-bold text-[#165C63] tracking-tight">GOODSEAL QC</span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1 text-slate-300 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveModule(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-xs font-medium rounded-lg transition-colors text-left whitespace-nowrap ${
                  active
                    ? 'bg-[#165C63] text-white'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-700/80 text-xs space-y-2.5">
          <div>
            <div className="flex items-center gap-2 text-slate-200 font-semibold truncate">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="truncate">{user.full_name}</span>
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5 truncate">
              {user.role} · {user.employee_id}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setSigError(null);
              setHasCanvasStroke(false);
              setShowSigModal(true);
            }}
            className="w-full px-2.5 py-1.5 text-[11px] font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-md inline-flex items-center justify-between gap-1.5 border border-slate-700"
          >
            <span className="inline-flex items-center gap-1.5">
              <PenTool className="w-3 h-3 text-teal-400" />
              <span>Digital Signature</span>
            </span>
            <span className={`text-[10px] ${user.signature_path ? 'text-emerald-400' : 'text-amber-300'}`}>
              {user.signature_path ? 'On File' : 'Not Set'}
            </span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Navigation Bar */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 text-slate-600 hover:text-slate-900 rounded-lg border border-slate-200"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 truncate">
              <span className="text-slate-400 hidden sm:inline">GoodSeal QC</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <span className="truncate">{currentNav?.label || 'Portal'}</span>
            </div>
          </div>

          {/* Global Search */}
          <div className="relative flex-1 max-w-md hidden md:block">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onFocus={() => searchResults.length > 0 && setShowSearchDropdown(true)}
              onBlur={() => setTimeout(() => setShowSearchDropdown(false), 180)}
              placeholder="Global search: products, batches, NCRs, COAs, docs..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#165C63]"
            />
            {showSearchDropdown && searchResults.length > 0 && (
              <div className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-72 overflow-y-auto z-50 divide-y divide-slate-100">
                {searchResults.map((res, idx) => (
                  <button
                    key={`${res.module}-${res.id}-${idx}`}
                    type="button"
                    onMouseDown={() => {
                      setActiveModule(res.module);
                      setShowSearchDropdown(false);
                      setSearchQuery('');
                    }}
                    className="w-full text-left px-3 py-2 hover:bg-slate-50 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-mono-tabular font-semibold text-[#0F1E36] mr-2">{res.code}</span>
                      <span className="text-slate-800 truncate">{res.title}</span>
                    </div>
                    <span className="text-[10px] text-slate-500 shrink-0">{res.type}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Notification Center & Account */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowNotifPanel(!showNotifPanel)}
                className="relative p-2 text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg hover:bg-slate-50"
                title="Quality Alerts & Notifications"
              >
                <Bell className="w-4 h-4" />
                {notifications.length > 0 && (
                  <span className="absolute -top-1 -right-1 px-1.5 py-0.2 bg-red-600 text-white text-[10px] font-mono-tabular font-bold rounded-full">
                    {notifications.length}
                  </span>
                )}
              </button>

              {showNotifPanel && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-xl shadow-lg z-50 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">Quality Alerts ({notifications.length})</span>
                    <button type="button" onClick={() => setShowNotifPanel(false)} className="text-slate-400 hover:text-slate-700">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500">No active quality alerts.</div>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            setActiveModule(n.module);
                            setShowNotifPanel(false);
                          }}
                          className="w-full text-left px-4 py-3 hover:bg-slate-50 text-xs space-y-0.5"
                        >
                          <div className="flex items-center justify-between">
                            <span
                              className={`font-semibold ${
                                n.severity === 'critical'
                                  ? 'text-red-700'
                                  : n.severity === 'warning'
                                    ? 'text-amber-700'
                                    : 'text-sky-700'
                              }`}
                            >
                              {n.category}
                            </span>
                            <FileText className="w-3 h-3 text-slate-400" />
                          </div>
                          <div className="font-medium text-slate-900 truncate">{n.title}</div>
                          <div className="text-[11px] text-slate-500">{n.detail}</div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="hidden sm:block text-right">
              <div className="text-xs font-semibold text-slate-900 leading-tight">{user.full_name}</div>
              <div className="text-[11px] text-slate-500 leading-tight">{user.role}</div>
            </div>

            <button
              type="button"
              onClick={handleSignOut}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </header>

        {/* Active Module Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {activeModule === 'dashboard' && <DashboardModule onNavigate={setActiveModule} />}
          {activeModule === 'products' && <ProductsModule permissions={permissions} />}
          {activeModule === 'customers' && <CustomersModule permissions={permissions} />}
          {activeModule === 'inspections' && <InspectionsModule permissions={permissions} />}
          {activeModule === 'ncrs' && <NcrModule permissions={permissions} />}
          {activeModule === 'samples' && <SamplesModule permissions={permissions} />}
          {activeModule === 'coas' && <CoaModule permissions={permissions} />}
          {activeModule === 'lab' && <LabModule permissions={permissions} />}
          {activeModule === 'documents' && <DocumentsModule permissions={permissions} />}
          {activeModule === 'courses' && <CoursesModule permissions={permissions} currentUser={user} />}
          {activeModule === 'analytics' && <AnalyticsSpcModule permissions={permissions} />}
          {activeModule === 'qms' && <QmsOperationsModule permissions={permissions} />}
          {activeModule === 'admin' && <AdminModule permissions={permissions} />}
        </main>
      </div>

      {/* Digital Signature Profile Modal */}
      {showSigModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl border border-slate-200 max-w-lg w-full p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Officer Digital Signature Profile</h3>
                <p className="text-[11px] text-slate-500">
                  Embedded automatically on COAs (F-12/04, F-12/27), NCRs (F-17/01), and QC Inspection PDFs.
                </p>
              </div>
              <button type="button" onClick={() => setShowSigModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            {sigError && <div className="p-2.5 bg-red-50 border border-red-200 rounded text-red-700">{sigError}</div>}

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-700">Current Signature on File</span>
                {user.signature_path && (
                  <button
                    type="button"
                    disabled={sigSaving}
                    onClick={clearSavedSignature}
                    className="text-red-700 hover:underline inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Remove</span>
                  </button>
                )}
              </div>
              {user.signature_path ? (
                <div className="bg-white border border-slate-200 rounded p-2 flex items-center justify-center min-h-[64px]">
                  <ProtectedImage filePath={user.signature_path} alt="Saved signature" className="max-h-16 w-auto object-contain" />
                </div>
              ) : (
                <div className="text-slate-500 py-3 text-center">No signature saved yet. Draw below or upload a PNG/JPG image.</div>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800">Option A: Draw Signature</span>
                <button type="button" onClick={clearSigCanvas} className="text-slate-600 hover:text-slate-900 underline">
                  Clear Pad
                </button>
              </div>
              <canvas
                id="user-signature-canvas"
                ref={sigCanvasRef}
                width={440}
                height={130}
                onPointerDown={(e) => {
                  const canvas = e.currentTarget;
                  const ctx = canvas.getContext('2d');
                  if (!ctx) return;
                  canvas.setPointerCapture(e.pointerId);
                  const pt = getCanvasCoords(canvas, e);
                  ctx.beginPath();
                  ctx.moveTo(pt.x, pt.y);
                  setSigDrawing(true);
                  setHasCanvasStroke(true);
                }}
                onPointerMove={(e) => {
                  if (!sigDrawing) return;
                  const canvas = e.currentTarget;
                  const ctx = canvas.getContext('2d');
                  if (!ctx) return;
                  const pt = getCanvasCoords(canvas, e);
                  ctx.lineTo(pt.x, pt.y);
                  ctx.stroke();
                }}
                onPointerUp={() => setSigDrawing(false)}
                onPointerLeave={() => setSigDrawing(false)}
                className="w-full h-32 bg-white border border-dashed border-slate-400 rounded-lg touch-none cursor-crosshair"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
              <label className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg cursor-pointer font-medium text-slate-700">
                <Upload className="w-3.5 h-3.5" />
                <span>Option B: Upload PNG / JPG</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleSignatureFileUpload(f);
                  }}
                />
              </label>

              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setShowSigModal(false)} className="px-3.5 py-2 border border-slate-300 rounded-lg">
                  Close
                </button>
                <button
                  type="button"
                  disabled={!hasCanvasStroke || sigSaving}
                  onClick={saveDrawnSignature}
                  className="px-4 py-2 bg-[#0F1E36] text-white rounded-lg disabled:opacity-40"
                >
                  {sigSaving ? 'Saving...' : 'Save Drawn Signature'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
