import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Calendar, 
  User, 
  Clock, 
  Plus, 
  CheckCircle2, 
  ClipboardList,
  Trash2,
  ChevronRight,
  Lock,
  X,
  AlertCircle
} from 'lucide-react';
import { 
  collection, 
  query, 
  orderBy, 
  onSnapshot, 
  addDoc, 
  deleteDoc, 
  doc, 
  updateDoc,
  serverTimestamp,
  Timestamp
} from 'firebase/firestore';
import { onAuthStateChanged } from 'firebase/auth';
import { db, auth, initAuth } from './firebase';

interface Order {
  id: string;
  name: string;
  date: string;
  period: number;
  status: 'pending' | 'completed';
  createdAt: number;
  browserId: string;
  creatorId: string;
}

// Error Boundary Component
class ErrorBoundary extends (React.Component as any) {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
          <div className="bg-white p-8 rounded-2xl shadow-xl border border-slate-200 max-w-md w-full text-center">
            <AlertCircle className="w-12 h-12 text-rose-500 mx-auto mb-4" />
            <h2 className="text-xl font-bold mb-2">出错了</h2>
            <p className="text-slate-500 text-sm mb-6">
              {this.state.error?.message || "发生了一个未知错误。"}
            </p>
            <button 
              onClick={() => window.location.reload()}
              className="px-6 py-2 bg-indigo-600 text-white rounded-xl font-semibold"
            >
              刷新页面
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function CampusApp() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [name, setName] = useState('');
  const [date, setDate] = useState('');
  const [period, setPeriod] = useState<number>(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  
  const [browserId, setBrowserId] = useState('');
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  
  const [showPasswordModal, setShowPasswordModal] = useState<{show: boolean, orderId: string}>({ show: false, orderId: '' });
  const [passwordInput, setPasswordInput] = useState('');
  const [passwordError, setPasswordError] = useState(false);

  // Initialize Browser ID and Auth
  useEffect(() => {
    let bid = localStorage.getItem('campus_browser_id');
    if (!bid) {
      bid = Math.random().toString(36).substring(2) + Date.now().toString(36);
      localStorage.setItem('campus_browser_id', bid);
    }
    setBrowserId(bid);

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      setIsAuthReady(true);
    });

    // Attempt to sign in
    initAuth().catch((err) => {
      if (err.code === 'auth/admin-restricted-operation') {
        setAuthError('setup_required');
      } else {
        setAuthError(err.message);
      }
      setIsAuthReady(true); // Allow UI to show error state
    });

    return () => unsubscribe();
  }, []);

  // Real-time Firestore Updates
  useEffect(() => {
    if (!isAuthReady) return;

    const q = query(collection(db, 'orders'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const ordersData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Order[];
      setOrders(ordersData);
    }, (error) => {
      console.error("Firestore Error: ", JSON.stringify({
        error: error.message,
        operationType: 'get',
        path: 'orders',
        authInfo: {
          userId: auth.currentUser?.uid,
          email: auth.currentUser?.email
        }
      }));
    });

    return () => unsubscribe();
  }, [isAuthReady]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !date || !currentUser) return;

    setIsSubmitting(true);
    try {
      const newOrderData = {
        name,
        date,
        period,
        status: 'pending',
        createdAt: Date.now(),
        browserId: browserId,
        creatorId: currentUser.uid,
      };

      await addDoc(collection(db, 'orders'), newOrderData);
      
      setName('');
      setDate('');
      setPeriod(1);
      setShowSuccess(true);
      setTimeout(() => setShowSuccess(false), 3000);
    } catch (error: any) {
      console.error("Firestore Error: ", JSON.stringify({
        error: error.message,
        operationType: 'create',
        path: 'orders',
        authInfo: {
          userId: auth.currentUser?.uid,
          email: auth.currentUser?.email
        }
      }));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteClick = (order: Order) => {
    const isOwner = order.creatorId === currentUser?.uid;
    const isRecent = Date.now() - order.createdAt < 10 * 60 * 1000;

    if (isOwner && isRecent) {
      // Owner within 10 mins, delete directly
      deleteOrder(order.id);
    } else {
      // Otherwise, password required
      setShowPasswordModal({ show: true, orderId: order.id });
      setPasswordInput('');
      setPasswordError(false);
    }
  };

  const deleteOrder = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'orders', id));
    } catch (error: any) {
      console.error("Firestore Error: ", JSON.stringify({
        error: error.message,
        operationType: 'delete',
        path: `orders/${id}`,
        authInfo: {
          userId: auth.currentUser?.uid,
          email: auth.currentUser?.email
        }
      }));
    }
  };

  const handlePasswordSubmit = () => {
    if (passwordInput === '123456') {
      deleteOrder(showPasswordModal.orderId);
      setShowPasswordModal({ show: false, orderId: '' });
    } else {
      setPasswordError(true);
    }
  };

  const toggleStatus = async (order: Order) => {
    try {
      const newStatus = order.status === 'pending' ? 'completed' : 'pending';
      await updateDoc(doc(db, 'orders', order.id), { status: newStatus });
    } catch (error: any) {
      console.error("Firestore Error: ", JSON.stringify({
        error: error.message,
        operationType: 'update',
        path: `orders/${order.id}`,
        authInfo: {
          userId: auth.currentUser?.uid,
          email: auth.currentUser?.email
        }
      }));
    }
  };

  if (!isAuthReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (authError === 'setup_required') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <div className="bg-white p-8 rounded-2xl shadow-xl border border-slate-200 max-w-md w-full text-center">
          <Lock className="w-12 h-12 text-amber-500 mx-auto mb-4" />
          <h2 className="text-xl font-bold mb-2">需要进行一次性设置</h2>
          <p className="text-slate-500 text-sm mb-6 leading-relaxed">
            为了确保您的云端数据库安全，请前往 Firebase 控制台开启“匿名登录”：
            <br /><br />
            1. 点击下方按钮进入控制台<br />
            2. 点击 <strong>“添加新提供程序”</strong><br />
            3. 选择 <strong>“匿名 (Anonymous)”</strong> 并点击 <strong>“启用”</strong>
          </p>
          <a 
            href="https://console.firebase.google.com/project/ai-studio-applet-webapp-b8a1a/authentication/providers"
            target="_blank"
            rel="noopener noreferrer"
            className="block w-full py-3 bg-indigo-600 text-white rounded-xl font-semibold mb-4"
          >
            前往控制台
          </a>
          <button 
            onClick={() => window.location.reload()}
            className="text-slate-400 text-sm hover:underline"
          >
            设置完成后刷新页面
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans selection:bg-indigo-100">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-indigo-600 rounded-lg flex items-center justify-center">
              <ClipboardList className="text-white w-5 h-5" />
            </div>
            <h1 className="font-bold text-xl tracking-tight">校园代课工单 (云端版)</h1>
          </div>
          <div className="text-sm text-slate-500 font-medium">
            {new Date().toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' })}
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Form Section */}
        <section className="lg:col-span-5">
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 sticky top-24"
          >
            <div className="flex items-center gap-2 mb-6">
              <Plus className="w-5 h-5 text-indigo-600" />
              <h2 className="text-lg font-semibold">新建代课申请</h2>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5 flex items-center gap-2">
                  <User className="w-4 h-4 text-slate-400" />
                  姓名
                </label>
                <input
                  required
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="请输入您的姓名"
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5 flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-slate-400" />
                  选择日期
                </label>
                <input
                  required
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-3 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-slate-400" />
                  选择课节
                </label>
                <div className="grid grid-cols-4 gap-3">
                  {[1, 2, 3, 4].map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPeriod(p)}
                      className={`py-3 rounded-xl font-medium transition-all border ${
                        period === p 
                          ? 'bg-indigo-600 border-indigo-600 text-white shadow-md shadow-indigo-200' 
                          : 'bg-white border-slate-200 text-slate-600 hover:border-indigo-300'
                      }`}
                    >
                      第 {p} 节
                    </button>
                  ))}
                </div>
              </div>

              <button
                disabled={isSubmitting}
                type="submit"
                className={`w-full py-3.5 rounded-xl font-semibold text-white transition-all flex items-center justify-center gap-2 ${
                  isSubmitting ? 'bg-indigo-400 cursor-not-allowed' : 'bg-indigo-600 hover:bg-indigo-700 active:scale-[0.98]'
                }`}
              >
                {isSubmitting ? (
                  <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <>提交工单 <ChevronRight className="w-4 h-4" /></>
                )}
              </button>
            </form>

            <AnimatePresence>
              {showSuccess && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="mt-4 p-3 bg-emerald-50 text-emerald-700 rounded-xl flex items-center gap-2 text-sm font-medium border border-emerald-100"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  工单提交成功！
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </section>

        {/* List Section */}
        <section className="lg:col-span-7">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-2">
              <ClipboardList className="w-5 h-5 text-slate-400" />
              <h2 className="text-lg font-semibold">工单列表</h2>
              <span className="ml-2 px-2 py-0.5 bg-slate-200 text-slate-600 text-xs font-bold rounded-full">
                {orders.length}
              </span>
            </div>
          </div>

          <div className="space-y-4">
            {orders.length === 0 ? (
              <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-12 flex flex-col items-center justify-center text-slate-400">
                <ClipboardList className="w-12 h-12 mb-4 opacity-20" />
                <p>暂无工单，快去提交一个吧</p>
              </div>
            ) : (
              <AnimatePresence mode="popLayout">
                {orders.map((order) => {
                  const isOwner = order.creatorId === currentUser?.uid;
                  const isRecent = Date.now() - order.createdAt < 10 * 60 * 1000;
                  
                  return (
                    <motion.div
                      key={order.id}
                      layout
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      className={`bg-white rounded-2xl border p-5 transition-all group relative ${
                        order.status === 'completed' ? 'border-slate-100 opacity-75' : 'border-slate-200 shadow-sm hover:shadow-md'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex gap-4">
                          <div className={`w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0 ${
                            order.status === 'completed' ? 'bg-slate-100 text-slate-400' : 'bg-indigo-50 text-indigo-600'
                          }`}>
                            <span className="text-lg font-bold">{order.period}</span>
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <h3 className={`font-bold text-lg ${order.status === 'completed' ? 'line-through text-slate-400' : 'text-slate-900'}`}>
                                {order.name}
                              </h3>
                              {isOwner && (
                                <span className="px-1.5 py-0.5 bg-indigo-50 text-indigo-500 text-[10px] font-bold rounded uppercase tracking-wider">本人</span>
                              )}
                            </div>
                            <div className="flex items-center gap-3 mt-1 text-sm text-slate-500">
                              <span className="flex items-center gap-1">
                                <Calendar className="w-3.5 h-3.5" />
                                {order.date}
                              </span>
                              <span className="flex items-center gap-1">
                                <Clock className="w-3.5 h-3.5" />
                                第 {order.period} 节课
                              </span>
                            </div>
                          </div>
                        </div>
                        
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => toggleStatus(order)}
                            className={`p-2 rounded-lg transition-colors ${
                              order.status === 'completed' 
                                ? 'text-emerald-600 bg-emerald-50' 
                                : 'text-slate-400 hover:text-emerald-600 hover:bg-emerald-50'
                            }`}
                            title={order.status === 'completed' ? "标记为待办" : "标记为完成"}
                          >
                            <CheckCircle2 className="w-5 h-5" />
                          </button>
                          <button
                            onClick={() => handleDeleteClick(order)}
                            className={`p-2 rounded-lg transition-colors relative ${
                              isOwner && isRecent 
                                ? 'text-slate-400 hover:text-rose-600 hover:bg-rose-50' 
                                : 'text-slate-300 hover:text-amber-600 hover:bg-amber-50'
                            }`}
                            title={isOwner && isRecent ? "删除" : "需要密码删除"}
                          >
                            <Trash2 className="w-5 h-5" />
                            {!(isOwner && isRecent) && <Lock className="w-2.5 h-2.5 absolute top-1 right-1" />}
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            )}
          </div>
        </section>
      </main>

      {/* Password Modal */}
      <AnimatePresence>
        {showPasswordModal.show && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowPasswordModal({ show: false, orderId: '' })}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="bg-white rounded-2xl shadow-xl border border-slate-200 p-6 w-full max-w-sm relative z-10"
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-bold flex items-center gap-2">
                  <Lock className="w-5 h-5 text-amber-500" />
                  需要管理员权限
                </h3>
                <button 
                  onClick={() => setShowPasswordModal({ show: false, orderId: '' })}
                  className="p-1 hover:bg-slate-100 rounded-full transition-colors"
                >
                  <X className="w-5 h-5 text-slate-400" />
                </button>
              </div>
              <p className="text-slate-500 text-sm mb-4">
                该工单已创建超过 10 分钟或非本人创建，删除需输入管理员密码。
              </p>
              <div className="space-y-4">
                <input
                  type="password"
                  value={passwordInput}
                  onChange={(e) => {
                    setPasswordInput(e.target.value);
                    setPasswordError(false);
                  }}
                  onKeyDown={(e) => e.key === 'Enter' && handlePasswordSubmit()}
                  placeholder="请输入密码 (123456)"
                  autoFocus
                  className={`w-full px-4 py-2.5 bg-slate-50 border rounded-xl outline-none transition-all ${
                    passwordError ? 'border-rose-500 ring-2 ring-rose-500/10' : 'border-slate-200 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/10'
                  }`}
                />
                {passwordError && (
                  <p className="text-rose-500 text-xs font-medium">密码错误，请重试。</p>
                )}
                <button
                  onClick={handlePasswordSubmit}
                  className="w-full py-3 bg-slate-900 text-white rounded-xl font-semibold hover:bg-slate-800 transition-all active:scale-[0.98]"
                >
                  确认删除
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Footer */}
      <footer className="max-w-5xl mx-auto px-4 py-12 text-center text-slate-400 text-sm">
        <p>© 2026 校园代课工单系统 · 极简高效</p>
        <p className="mt-1 text-[10px] opacity-50 font-mono">ID: {browserId}</p>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <CampusApp />
    </ErrorBoundary>
  );
}
