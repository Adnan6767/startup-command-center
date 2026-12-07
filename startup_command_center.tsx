import React, { useState, useEffect, useMemo } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, collection, doc, setDoc, onSnapshot, updateDoc, deleteDoc } from 'firebase/firestore';
import { 
  LayoutDashboard, CheckSquare, BookOpen, Users, LogOut, Plus, 
  UploadCloud, HeartPulse, Flame, CheckCircle2, ShieldAlert, ArrowRight,
  Edit, Trash2
} from 'lucide-react';
import { PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts';

// --- Firebase Initialization ---
const firebaseConfig = typeof __firebase_config !== 'undefined' ? JSON.parse(__firebase_config) : {};
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const appId = typeof __app_id !== 'undefined' ? __app_id : 'startup-command-center';

// Helper to enforce strict public data paths
const getPubCollection = (collName) => collection(db, 'artifacts', appId, 'public', 'data', collName);
const getPubDoc = (collName, docId) => doc(db, 'artifacts', appId, 'public', 'data', collName, docId);

export default function App() {
  // --- Core States ---
  const [fbUser, setFbUser] = useState(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  
  // Data States
  const [workspace, setWorkspace] = useState(null);
  const [profiles, setProfiles] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [uploads, setUploads] = useState([]);
  
  // Local Auth State
  const [myProfileId, setMyProfileId] = useState(localStorage.getItem('scc_profile_id') || null);
  const myProfile = profiles.find(p => p.id === myProfileId);

  // UI States
  const [activeTab, setActiveTab] = useState('dashboard');
  const [authView, setAuthView] = useState('select'); // select, admin-register, member-register, login
  const [authError, setAuthError] = useState('');
  
  // Modal States
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [showMilestoneModal, setShowMilestoneModal] = useState(false);
  const [showEditWorkspaceModal, setShowEditWorkspaceModal] = useState(false);

  // --- 1. Firebase Authentication (Auth before Queries) ---
  useEffect(() => {
    const initAuth = async () => {
      try {
        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
          await signInWithCustomToken(auth, __initial_auth_token);
        } else {
          await signInAnonymously(auth);
        }
      } catch (err) {
        console.error("Auth init error:", err);
      }
    };
    initAuth();

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFbUser(user);
      setIsAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // --- 2. Firestore Listeners ---
  useEffect(() => {
    if (!fbUser) return;

    const unsubs = [];

    // Listen to Workspace Config
    unsubs.push(onSnapshot(getPubCollection('workspace'), (snap) => {
      if (!snap.empty) {
        setWorkspace({ id: snap.docs[0].id, ...snap.docs[0].data() });
      } else {
        setWorkspace(null);
      }
    }, (err) => console.error(err)));

    // Listen to Profiles
    unsubs.push(onSnapshot(getPubCollection('profiles'), (snap) => {
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      setProfiles(data);
    }, (err) => console.error(err)));

    // Listen to Tasks (Fetch all, sort in JS - Rule 2)
    unsubs.push(onSnapshot(getPubCollection('tasks'), (snap) => {
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      data.sort((a, b) => b.createdAt - a.createdAt);
      setTasks(data);
    }, (err) => console.error(err)));

    // Listen to Uploads (Fetch all, sort in JS - Rule 2)
    unsubs.push(onSnapshot(getPubCollection('uploads'), (snap) => {
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      data.sort((a, b) => b.createdAt - a.createdAt);
      setUploads(data);
    }, (err) => console.error(err)));

    return () => unsubs.forEach(unsub => unsub());
  }, [fbUser]);

  // --- Automated Growth Engine Helper ---
  const calculateStreak = (activityByDate) => {
    if (!activityByDate) return 0;
    let streak = 0;
    const d = new Date();
    while (true) {
      const iso = d.toISOString().split('T')[0];
      if (activityByDate[iso] && activityByDate[iso] > 0) {
        streak++;
        d.setDate(d.getDate() - 1);
      } else {
        break;
      }
    }
    return streak;
  };

  const recordContribution = async (profile, type) => {
    const today = new Date().toISOString().split('T')[0];
    const activity = { ...(profile.activityByDate || {}) };
    activity[today] = (activity[today] || 0) + 1;
    
    const newStreak = calculateStreak(activity);

    const updates = {
      activityByDate: activity,
      streak: newStreak
    };
    
    if (type === 'TASK') updates.tasksCompleted = (profile.tasksCompleted || 0) + 1;
    if (type === 'UPLOAD') updates.uploadsCount = (profile.uploadsCount || 0) + 1;

    await updateDoc(getPubDoc('profiles', profile.id), updates);
  };

  // --- Auth Handlers ---
  const handleAdminRegister = async (e) => {
    e.preventDefault();
    setAuthError('');
    const fd = new FormData(e.target);
    const name = fd.get('name');
    const password = fd.get('password');
    const startupName = fd.get('startupName');
    
    if (profiles.some(p => p.name.toLowerCase() === name.toLowerCase())) {
      return setAuthError('Name already exists. Please login.');
    }

    const profileId = `prof_${Date.now()}`;
    const newProfile = {
      name, password, role: 'Founder / Admin', isAdmin: true,
      tasksCompleted: 0, uploadsCount: 0, streak: 0, morale: 9, activityByDate: {}
    };

    // Create Workspace Config if it doesn't exist
    if (!workspace) {
      await setDoc(getPubDoc('workspace', 'config'), {
        startupName,
        idea: fd.get('idea'),
        targetSize: Number(fd.get('targetSize')),
        milestoneProgress: 0
      });
    }

    await setDoc(getPubDoc('profiles', profileId), newProfile);
    setMyProfileId(profileId);
    localStorage.setItem('scc_profile_id', profileId);
  };

  const handleMemberRegister = async (e) => {
    e.preventDefault();
    setAuthError('');
    const fd = new FormData(e.target);
    const name = fd.get('name');
    
    if (profiles.some(p => p.name.toLowerCase() === name.toLowerCase())) {
      return setAuthError('Name already exists. Please login.');
    }

    const profileId = `prof_${Date.now()}`;
    const newProfile = {
      name, password: fd.get('password'), role: fd.get('role'), isAdmin: false,
      tasksCompleted: 0, uploadsCount: 0, streak: 0, morale: 8, activityByDate: {}
    };

    await setDoc(getPubDoc('profiles', profileId), newProfile);
    setMyProfileId(profileId);
    localStorage.setItem('scc_profile_id', profileId);
  };

  const handleLogin = (e) => {
    e.preventDefault();
    setAuthError('');
    const name = e.target.name.value;
    const password = e.target.password.value;
    
    const user = profiles.find(p => p.name.toLowerCase() === name.toLowerCase() && p.password === password);
    if (!user) return setAuthError('Invalid credentials.');
    
    setMyProfileId(user.id);
    localStorage.setItem('scc_profile_id', user.id);
  };

  const handleLogout = () => {
    setMyProfileId(null);
    localStorage.removeItem('scc_profile_id');
    setAuthView('select');
  };

  // --- Data Handlers ---
  const handleAddTask = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const assigneeId = fd.get('assigneeId');
    
    let assigneeName = 'All Members';
    if (assigneeId !== 'all') {
      const assignee = profiles.find(p => p.id === assigneeId);
      assigneeName = assignee ? assignee.name : 'Unknown';
    }

    const newTask = {
      title: fd.get('title'),
      desc: fd.get('desc'),
      assigneeId,
      assigneeName,
      deadline: fd.get('deadline'),
      status: 'todo',
      rewarded: false,
      createdAt: Date.now()
    };
    
    await setDoc(getPubDoc('tasks', `task_${Date.now()}`), newTask);
    setShowTaskModal(false);
  };

  const handleUpdateTaskStatus = async (task, newStatus) => {
    if (task.assigneeId !== 'all' && task.assigneeId !== myProfileId && !myProfile.isAdmin) {
      setAuthError('Only assigned members or Admins can update this task.');
      setTimeout(() => setAuthError(''), 3000);
      return;
    }

    const updates = { status: newStatus };
    if (newStatus === 'done' && !task.rewarded) {
      updates.rewarded = true;
      const assigneeProfile = profiles.find(p => p.id === task.assigneeId);
      if (assigneeProfile) {
        await recordContribution(assigneeProfile, 'TASK');
      }
    }
    await updateDoc(getPubDoc('tasks', task.id), updates);
  };

  const handleAddUpload = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const rawTags = fd.get('hashtags');
    const hashtags = rawTags.split(/[\s,]+/).filter(Boolean).map(t => t.startsWith('#') ? t : `#${t}`);

    const newUpload = {
      authorId: myProfile.id,
      authorName: myProfile.name,
      authorRole: myProfile.role,
      title: fd.get('title'),
      link: fd.get('link'),
      desc: fd.get('desc'),
      hashtags,
      timestamp: new Date().toLocaleString(),
      createdAt: Date.now()
    };

    await setDoc(getPubDoc('uploads', `up_${Date.now()}`), newUpload);
    await recordContribution(myProfile, 'UPLOAD');
    setShowUploadModal(false);
  };

  const updateMorale = async (val) => {
    await updateDoc(getPubDoc('profiles', myProfile.id), { morale: Number(val) });
  };

  const updateMilestone = async (e) => {
    e.preventDefault();
    const val = Number(e.target.progress.value);
    await updateDoc(getPubDoc('workspace', workspace.id), { milestoneProgress: val });
    setShowMilestoneModal(false);
  };

  const handleEditWorkspace = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await updateDoc(getPubDoc('workspace', workspace.id), {
      startupName: fd.get('startupName'),
      idea: fd.get('idea')
    });
    setShowEditWorkspaceModal(false);
  };

  const handleDeleteMember = async (id) => {
    if (window.confirm("Are you sure you want to remove this team member?")) {
      await deleteDoc(getPubDoc('profiles', id));
    }
  };


  // ==========================================
  // RENDER: Loading State
  // ==========================================
  if (isAuthLoading) {
    return <div className="min-h-screen bg-[#09090B] flex items-center justify-center text-[#E11D48]">Loading Core Systems...</div>;
  }

  // ==========================================
  // RENDER: Authentication Screen
  // ==========================================
  if (!myProfile) {
    return (
      <div className="min-h-screen bg-[#09090B] text-white flex flex-col items-center justify-center p-6 relative overflow-hidden">
        <div className="absolute -top-32 -left-32 w-96 h-96 bg-[#E11D48]/10 rounded-full blur-3xl"></div>
        <div className="absolute -bottom-32 -right-32 w-96 h-96 bg-[#E11D48]/10 rounded-full blur-3xl"></div>
        
        <div className="text-center z-10 mb-12">
          <h1 className="text-4xl md:text-5xl font-extrabold tracking-tight">
            Startup <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#E11D48] to-rose-400">Command Center</span>
          </h1>
          <p className="text-zinc-400 mt-3">High-accountability workspace for aggressive growth teams.</p>
        </div>

        {authView === 'select' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-3xl w-full z-10">
            <div onClick={() => setAuthView(workspace ? 'login' : 'admin-register')} className="bg-[#121216]/80 backdrop-blur border border-zinc-800 hover:border-[#E11D48]/50 p-8 rounded-2xl cursor-pointer group transition-all">
              <ShieldAlert className="w-10 h-10 text-[#E11D48] mb-4 group-hover:scale-110 transition-transform" />
              <h2 className="text-2xl font-bold mb-2">Admin Portal</h2>
              <p className="text-zinc-400 text-sm">Workspace Creator. Set vision, assign tasks, and build custom milestones.</p>
            </div>
            <div onClick={() => setAuthView(workspace ? 'login' : 'member-register')} className="bg-[#121216]/80 backdrop-blur border border-zinc-800 hover:border-[#E11D48]/50 p-8 rounded-2xl cursor-pointer group transition-all">
              <Users className="w-10 h-10 text-white mb-4 group-hover:scale-110 transition-transform" />
              <h2 className="text-2xl font-bold mb-2">Member Portal</h2>
              <p className="text-zinc-400 text-sm">Execute tasks, upload learnings, build streaks, and log morale.</p>
            </div>
          </div>
        )}

        {authView !== 'select' && (
          <div className="bg-[#121216]/90 backdrop-blur border border-zinc-800 p-8 rounded-2xl max-w-md w-full z-10">
            <button onClick={() => setAuthView('select')} className="text-xs text-zinc-400 hover:text-white mb-6 flex items-center">
              &larr; Back to Selection
            </button>
            
            <div className="flex gap-2 mb-6">
              <button onClick={() => setAuthView('login')} className={`flex-1 py-2 text-sm font-semibold rounded-lg transition ${authView === 'login' ? 'bg-[#E11D48] text-white' : 'text-zinc-400 hover:text-white bg-zinc-900'}`}>Login</button>
              <button onClick={() => setAuthView(workspace ? 'member-register' : 'admin-register')} className={`flex-1 py-2 text-sm font-semibold rounded-lg transition ${authView !== 'login' ? 'bg-[#E11D48] text-white' : 'text-zinc-400 hover:text-white bg-zinc-900'}`}>Create Account</button>
            </div>

            {authError && <div className="p-3 mb-4 rounded bg-red-950/50 border border-red-900 text-red-200 text-xs">{authError}</div>}

            {authView === 'login' && (
              <form onSubmit={handleLogin} className="space-y-4">
                <input name="name" required placeholder="Registered Name" className="w-full px-4 py-2.5 rounded-lg bg-[#09090B] border border-zinc-800 text-sm focus:border-[#E11D48] outline-none" />
                <input name="password" type="password" required placeholder="Password" className="w-full px-4 py-2.5 rounded-lg bg-[#09090B] border border-zinc-800 text-sm focus:border-[#E11D48] outline-none" />
                <button className="w-full py-2.5 rounded-lg bg-[#E11D48] hover:bg-rose-600 font-bold text-sm transition">Enter Workspace</button>
              </form>
            )}

            {authView === 'admin-register' && (
              <form onSubmit={handleAdminRegister} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <input name="name" required placeholder="Your Name" className="w-full px-4 py-2 rounded-lg bg-[#09090B] border border-zinc-800 text-sm focus:border-[#E11D48] outline-none" />
                  <input name="password" type="password" required placeholder="Password" className="w-full px-4 py-2 rounded-lg bg-[#09090B] border border-zinc-800 text-sm focus:border-[#E11D48] outline-none" />
                </div>
                {!workspace && (
                  <>
                    <input name="startupName" required placeholder="Startup Name" className="w-full px-4 py-2 rounded-lg bg-[#09090B] border border-zinc-800 text-sm focus:border-[#E11D48] outline-none" />
                    <textarea name="idea" required rows="2" placeholder="Core Vision / Idea" className="w-full px-4 py-2 rounded-lg bg-[#09090B] border border-zinc-800 text-sm focus:border-[#E11D48] outline-none"></textarea>
                    <input name="targetSize" type="number" required placeholder="Target Team Size (e.g. 4)" className="w-full px-4 py-2 rounded-lg bg-[#09090B] border border-zinc-800 text-sm focus:border-[#E11D48] outline-none" />
                  </>
                )}
                <button className="w-full py-2.5 rounded-lg bg-[#E11D48] hover:bg-rose-600 font-bold text-sm transition">Initialize Workspace</button>
              </form>
            )}

            {authView === 'member-register' && (
              <form onSubmit={handleMemberRegister} className="space-y-4">
                <input name="name" required placeholder="Member Name" className="w-full px-4 py-2.5 rounded-lg bg-[#09090B] border border-zinc-800 text-sm focus:border-[#E11D48] outline-none" />
                <input name="password" type="password" required placeholder="Password" className="w-full px-4 py-2.5 rounded-lg bg-[#09090B] border border-zinc-800 text-sm focus:border-[#E11D48] outline-none" />
                <input name="role" required placeholder="Role (e.g. AI Engineer)" className="w-full px-4 py-2.5 rounded-lg bg-[#09090B] border border-zinc-800 text-sm focus:border-[#E11D48] outline-none" />
                <button className="w-full py-2.5 rounded-lg bg-[#E11D48] hover:bg-rose-600 font-bold text-sm transition">Join Team</button>
              </form>
            )}
          </div>
        )}
      </div>
    );
  }

  // ==========================================
  // RENDER: Main Application
  // ==========================================
  
  // Computed Stats
  const completedTasks = tasks.filter(t => t.status === 'done').length;
  const avgMorale = profiles.length > 0 ? (profiles.reduce((acc, p) => acc + (p.morale || 8), 0) / profiles.length).toFixed(1) : 0;
  const doughnutData = workspace ? [
    { name: 'Completed', value: workspace.milestoneProgress || 0 },
    { name: 'Remaining', value: 100 - (workspace.milestoneProgress || 0) }
  ] : [];
  
  const barChartData = profiles.map(p => ({
    name: p.name,
    Tasks: p.tasksCompleted || 0,
    Uploads: p.uploadsCount || 0
  }));

  const navBtnClass = (id) => `w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition ${activeTab === id ? 'bg-[#E11D48]/15 text-[#E11D48] border border-[#E11D48]/30' : 'text-zinc-400 hover:text-white hover:bg-zinc-900 border border-transparent'}`;

  return (
    <div className="min-h-screen bg-[#09090B] text-white flex flex-col md:flex-row font-sans">
      
      {/* SIDEBAR */}
      <aside className="w-full md:w-64 bg-[#121216] border-b md:border-b-0 md:border-r border-zinc-800 flex flex-col shrink-0">
        <div className="p-6 border-b border-zinc-800">
          <h2 className="font-extrabold text-lg truncate text-white">{workspace?.startupName || 'Startup HQ'}</h2>
          <span className="text-xs text-[#E11D48] font-semibold uppercase tracking-wider">Command Center</span>
        </div>
        
        <div className="p-4">
          <button onClick={() => setShowUploadModal(true)} className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#E11D48] to-rose-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-[#E11D48]/20 hover:opacity-90 transition">
            <UploadCloud className="w-4 h-4" /> Upload Learnings
          </button>
        </div>

        <nav className="flex-1 px-4 py-2 space-y-2 overflow-y-auto">
          <button onClick={() => setActiveTab('dashboard')} className={navBtnClass('dashboard')}><LayoutDashboard className="w-4 h-4" /> Dashboard</button>
          <button onClick={() => setActiveTab('tasks')} className={navBtnClass('tasks')}><CheckSquare className="w-4 h-4" /> Task Board</button>
          <button onClick={() => setActiveTab('knowledge')} className={navBtnClass('knowledge')}><BookOpen className="w-4 h-4" /> Knowledge Hub</button>
          <button onClick={() => setActiveTab('team')} className={navBtnClass('team')}><Users className="w-4 h-4" /> Team & Growth</button>
        </nav>

        <div className="p-5 border-t border-zinc-800 bg-black/20">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-full bg-[#E11D48]/20 border border-[#E11D48] flex items-center justify-center font-bold text-[#E11D48]">
              {myProfile.name.charAt(0)}
            </div>
            <div className="truncate">
              <p className="text-sm font-bold truncate">{myProfile.name}</p>
              <p className="text-[10px] text-zinc-400 uppercase">{myProfile.isAdmin ? 'Admin' : 'Member'}</p>
            </div>
          </div>
          <button onClick={handleLogout} className="w-full py-2 rounded-lg border border-zinc-800 hover:border-red-500/50 text-zinc-400 hover:text-red-400 text-xs font-semibold flex items-center justify-center gap-2 transition">
            <LogOut className="w-3.5 h-3.5" /> Secure Logout
          </button>
        </div>
      </aside>

      {/* MAIN CONTENT AREA */}
      <main className="flex-1 overflow-y-auto p-4 md:p-8">
        
        {/* GLOBAL ERRORS */}
        {authError && (
          <div className="mb-6 p-4 rounded-xl bg-red-950/50 border border-red-900 text-red-200 text-sm flex items-center justify-between">
            {authError}
            <button onClick={() => setAuthError('')}>✕</button>
          </div>
        )}

        {/* TAB: DASHBOARD */}
        {activeTab === 'dashboard' && (
          <div className="space-y-8 animate-in fade-in duration-300">
            {/* Banner */}
            <div className="relative rounded-3xl p-8 bg-gradient-to-r from-[#1A0A0F] to-[#121216] border border-[#E11D48]/30 overflow-hidden shadow-2xl shadow-[#E11D48]/5">
              <div className="absolute top-0 right-0 w-64 h-64 bg-[#E11D48]/10 rounded-full blur-3xl pointer-events-none transform translate-x-1/2 -translate-y-1/2"></div>
              <div className="relative z-10">
                <div className="flex justify-between items-start">
                  <div>
                    <span className="px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest bg-[#E11D48] text-white">Vision Board</span>
                    <h1 className="text-3xl md:text-4xl font-extrabold mt-4 mb-2">{workspace?.startupName}</h1>
                  </div>
                  {myProfile.isAdmin && (
                    <button onClick={() => setShowEditWorkspaceModal(true)} className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-xs font-bold transition flex items-center gap-1.5 border border-zinc-700 text-white">
                      <Edit className="w-3.5 h-3.5"/> Edit Vision
                    </button>
                  )}
                </div>
                <p className="text-zinc-300 italic max-w-2xl leading-relaxed mt-2">"{workspace?.idea}"</p>
                <div className="mt-6 flex items-center gap-4 text-xs font-semibold text-zinc-500">
                  <span className="flex items-center gap-1.5"><Users className="w-4 h-4 text-[#E11D48]" /> Team: {profiles.length} / {workspace?.targetSize}</span>
                  <span className="flex items-center gap-1.5"><Flame className="w-4 h-4 text-orange-500" /> Active Workspace</span>
                </div>
              </div>
            </div>

            {/* Quick Stats Grid */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {[
                { label: 'Tasks Executed', val: `${completedTasks}/${tasks.length}`, icon: <CheckCircle2 className="text-emerald-500" /> },
                { label: 'Knowledge Shared', val: uploads.length, icon: <BookOpen className="text-blue-500" /> },
                { label: 'Milestone Phase', val: `${workspace?.milestoneProgress || 0}%`, icon: <CheckSquare className="text-purple-500" /> },
                { label: 'Team Morale', val: `${avgMorale}/10`, icon: <HeartPulse className="text-[#E11D48]" /> }
              ].map((s, i) => (
                <div key={i} className="bg-[#121216] p-5 rounded-2xl border border-zinc-800">
                  <div className="flex justify-between items-start mb-2">
                    <span className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">{s.label}</span>
                    <div className="w-8 h-8 rounded-lg bg-black/30 flex items-center justify-center">{s.icon}</div>
                  </div>
                  <p className="text-2xl font-extrabold text-white">{s.val}</p>
                </div>
              ))}
            </div>

            {/* Charts Section */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-1 bg-[#121216] p-6 rounded-2xl border border-zinc-800 flex flex-col">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-bold text-sm">Overall Progress</h3>
                  {myProfile.isAdmin && (
                    <button onClick={() => setShowMilestoneModal(true)} className="text-[10px] text-[#E11D48] hover:underline">Update</button>
                  )}
                </div>
                <div className="flex-1 min-h-[200px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={doughnutData} innerRadius={60} outerRadius={80} dataKey="value" stroke="none">
                        <Cell fill="#E11D48" />
                        <Cell fill="#27272A" />
                      </Pie>
                      <Tooltip contentStyle={{ backgroundColor: '#09090B', borderColor: '#27272A' }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
              
              <div className="lg:col-span-2 bg-[#121216] p-6 rounded-2xl border border-zinc-800 flex flex-col">
                <h3 className="font-bold text-sm mb-4">Team Contributions</h3>
                <div className="flex-1 min-h-[200px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={barChartData} margin={{ top: 5, right: 0, left: -20, bottom: 0 }}>
                      <XAxis dataKey="name" stroke="#52525B" tick={{ fontSize: 12 }} />
                      <YAxis stroke="#52525B" tick={{ fontSize: 12 }} />
                      <Tooltip contentStyle={{ backgroundColor: '#09090B', borderColor: '#27272A', borderRadius: '8px' }} />
                      <Legend wrapperStyle={{ fontSize: '12px' }}/>
                      <Bar dataKey="Tasks" fill="#E11D48" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="Uploads" fill="#3B82F6" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB: TASKS (KANBAN) */}
        {activeTab === 'tasks' && (
          <div className="h-full flex flex-col animate-in fade-in duration-300">
            <div className="flex items-center justify-between mb-8">
              <div>
                <h2 className="text-2xl font-bold text-white">Task Board</h2>
                <p className="text-xs text-zinc-400 mt-1">Strict deadlines. Automated growth logging upon completion.</p>
              </div>
              <button onClick={() => setShowTaskModal(true)} className="px-4 py-2.5 rounded-xl bg-[#E11D48] hover:bg-rose-600 text-white font-bold text-xs flex items-center gap-2 transition">
                <Plus className="w-4 h-4" /> Assign Task
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 flex-1 items-start">
              {['todo', 'progress', 'done'].map(status => (
                <div key={status} className="bg-[#121216] rounded-2xl p-4 border border-zinc-800 flex flex-col">
                  <div className={`text-xs font-bold uppercase tracking-wider mb-4 px-2 py-1 rounded w-fit ${status === 'todo' ? 'bg-zinc-800 text-zinc-300' : status === 'progress' ? 'bg-amber-950/50 text-amber-500' : 'bg-emerald-950/50 text-emerald-500'}`}>
                    {status === 'todo' ? 'To Do' : status === 'progress' ? 'In Progress' : 'Completed'}
                  </div>
                  
                  <div className="space-y-3">
                    {tasks.filter(t => t.status === status).map(task => {
                      const isOverdue = status !== 'done' && new Date(task.deadline) < new Date();
                      return (
                        <div key={task.id} className={`p-4 rounded-xl bg-[#09090B] border ${isOverdue ? 'border-[#E11D48]' : 'border-zinc-800'} relative group`}>
                          <h4 className="text-sm font-bold text-white pr-6">{task.title}</h4>
                          {task.desc && <p className="text-[11px] text-zinc-400 mt-2 leading-relaxed">{task.desc}</p>}
                          
                          <div className="flex items-center justify-between mt-4 pt-3 border-t border-zinc-800/80">
                            <span className="text-[10px] px-2 py-0.5 rounded bg-[#E11D48]/10 text-[#E11D48] font-bold">{task.assigneeName}</span>
                            <span className={`text-[10px] font-bold ${isOverdue ? 'text-[#E11D48]' : 'text-zinc-500'}`}>Due: {task.deadline}</span>
                          </div>

                          {/* Task Actions */}
                          <div className="mt-3 flex gap-2">
                            {status !== 'todo' && <button onClick={() => handleUpdateTaskStatus(task, 'todo')} className="flex-1 py-1.5 rounded-lg bg-zinc-800 text-xs font-semibold text-zinc-300 hover:bg-zinc-700">To Do</button>}
                            {status !== 'progress' && <button onClick={() => handleUpdateTaskStatus(task, 'progress')} className="flex-1 py-1.5 rounded-lg bg-amber-950 text-xs font-semibold text-amber-500 hover:bg-amber-900">Start</button>}
                            {status !== 'done' && <button onClick={() => handleUpdateTaskStatus(task, 'done')} className="flex-1 py-1.5 rounded-lg bg-emerald-950 text-xs font-semibold text-emerald-500 hover:bg-emerald-900">Tick Done</button>}
                          </div>
                        </div>
                      )
                    })}
                    {tasks.filter(t => t.status === status).length === 0 && (
                      <div className="text-center py-8 text-xs text-zinc-600 border border-dashed border-zinc-800 rounded-xl">No tasks here</div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB: KNOWLEDGE HUB */}
        {activeTab === 'knowledge' && (
          <div className="animate-in fade-in duration-300 max-w-3xl mx-auto">
            <div className="flex items-center justify-between mb-8">
              <div>
                <h2 className="text-2xl font-bold text-white">Knowledge Hub</h2>
                <p className="text-xs text-zinc-400 mt-1">Daily learnings, shared links, and internal research feed.</p>
              </div>
              <button onClick={() => setShowUploadModal(true)} className="px-4 py-2.5 rounded-xl bg-[#E11D48] hover:bg-rose-600 text-white font-bold text-xs flex items-center gap-2 transition shadow-lg shadow-[#E11D48]/20">
                <UploadCloud className="w-4 h-4" /> Share Link
              </button>
            </div>

            <div className="space-y-4">
              {uploads.length === 0 ? (
                <div className="text-center py-20 bg-[#121216] border border-zinc-800 rounded-3xl">
                  <BookOpen className="w-12 h-12 text-zinc-700 mx-auto mb-4" />
                  <h3 className="text-lg font-bold text-white mb-2">Feed is Empty</h3>
                  <p className="text-zinc-500 text-sm">Upload your first piece of research to start the momentum.</p>
                </div>
              ) : (
                uploads.map(up => (
                  <div key={up.id} className="bg-[#121216] p-6 rounded-2xl border border-zinc-800 shadow-xl">
                    <div className="flex items-center gap-3 mb-4">
                      <div className="w-10 h-10 rounded-full bg-[#E11D48]/20 border border-[#E11D48] flex items-center justify-center font-bold text-[#E11D48]">
                        {up.authorName.charAt(0)}
                      </div>
                      <div>
                        <p className="text-sm font-bold text-white">{up.authorName} <span className="text-zinc-500 font-normal">({up.authorRole})</span></p>
                        <p className="text-[10px] text-zinc-500">{up.timestamp}</p>
                      </div>
                    </div>
                    
                    <h4 className="text-lg font-bold text-white mb-2">{up.title}</h4>
                    <p className="text-sm text-zinc-300 leading-relaxed mb-4">{up.desc}</p>
                    
                    {up.link && (
                      <a href={up.link} target="_blank" rel="noopener noreferrer" className="flex items-center justify-between p-3 rounded-xl bg-[#09090B] border border-zinc-800 hover:border-[#E11D48] transition group mb-4">
                        <span className="text-xs font-semibold text-zinc-400 group-hover:text-[#E11D48] truncate pr-4">{up.link}</span>
                        <ArrowRight className="w-4 h-4 text-zinc-600 group-hover:text-[#E11D48] shrink-0" />
                      </a>
                    )}
                    
                    <div className="flex flex-wrap gap-2">
                      {up.hashtags.map(tag => (
                        <span key={tag} className="text-[10px] px-2.5 py-1 rounded-full bg-zinc-800 text-zinc-400 font-semibold">{tag}</span>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* TAB: TEAM & MORALE */}
        {activeTab === 'team' && (
          <div className="animate-in fade-in duration-300">
            <h2 className="text-2xl font-bold text-white mb-1">Team Roster & Automated Growth</h2>
            <p className="text-xs text-zinc-400 mb-8">Performance metrics update automatically when work is executed.</p>

            {/* Morale Widget */}
            <div className="bg-gradient-to-r from-[#121216] to-[#1A0A0F] border border-[#E11D48]/30 rounded-3xl p-6 mb-8 flex flex-col md:flex-row md:items-center justify-between gap-6 shadow-xl">
              <div>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#E11D48] text-white">Your Weekly Check-in</span>
                <h3 className="text-xl font-bold text-white mt-3">How is your startup energy today?</h3>
                <p className="text-xs text-zinc-400 mt-1">If team average drops, coordinate workload to prevent burnout.</p>
              </div>
              <div className="flex items-center gap-4 bg-[#09090B] p-4 rounded-2xl border border-zinc-800 shrink-0">
                <input 
                  type="range" min="1" max="10" 
                  value={myProfile.morale || 8} 
                  onChange={(e) => updateMorale(e.target.value)}
                  className="w-40 accent-[#E11D48]"
                />
                <span className="text-2xl font-extrabold text-[#E11D48] w-12 text-center">{myProfile.morale || 8}</span>
              </div>
            </div>

            {/* Roster Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {profiles.map(p => (
                <div key={p.id} className="bg-[#121216] p-6 rounded-3xl border border-zinc-800 relative overflow-hidden group">
                  <div className={`absolute top-0 left-0 w-full h-1 ${p.isAdmin ? 'bg-[#E11D48]' : 'bg-zinc-700'}`}></div>
                  
                  <div className="flex justify-between items-start mb-6">
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 rounded-2xl bg-[#09090B] border border-zinc-700 flex items-center justify-center font-extrabold text-lg text-white">
                        {p.name.charAt(0)}
                      </div>
                      <div>
                        <h4 className="font-bold text-white flex items-center gap-2">
                          {p.name}
                          {p.isAdmin && <ShieldAlert className="w-3.5 h-3.5 text-[#E11D48]" />}
                        </h4>
                        <p className="text-xs text-zinc-500">{p.role}</p>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-2">
                      <div className="flex items-center gap-1 bg-orange-500/10 px-2 py-1 rounded-md border border-orange-500/20">
                        <Flame className="w-3.5 h-3.5 text-orange-500" />
                        <span className="text-xs font-bold text-orange-500">{p.streak || 0}</span>
                      </div>
                      {myProfile.isAdmin && p.id !== myProfile.id && (
                        <button onClick={() => handleDeleteMember(p.id)} className="text-[10px] text-zinc-500 hover:text-red-500 transition flex items-center gap-1">
                          <Trash2 className="w-3 h-3"/> Remove
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div className="bg-[#09090B] p-3 rounded-xl border border-zinc-800/50 text-center">
                      <p className="text-xl font-extrabold text-white">{p.tasksCompleted || 0}</p>
                      <p className="text-[9px] uppercase tracking-wider text-zinc-500 font-bold mt-1">Tasks</p>
                    </div>
                    <div className="bg-[#09090B] p-3 rounded-xl border border-zinc-800/50 text-center">
                      <p className="text-xl font-extrabold text-white">{p.uploadsCount || 0}</p>
                      <p className="text-[9px] uppercase tracking-wider text-zinc-500 font-bold mt-1">Uploads</p>
                    </div>
                    <div className="bg-[#09090B] p-3 rounded-xl border border-zinc-800/50 text-center">
                      <p className={`text-xl font-extrabold ${(p.morale || 8) < 5 ? 'text-[#E11D48]' : 'text-emerald-500'}`}>{p.morale || 8}</p>
                      <p className="text-[9px] uppercase tracking-wider text-zinc-500 font-bold mt-1">Morale</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* ==========================================
          MODALS
      ========================================== */}

      {/* 1. Add Task Modal */}
      {showTaskModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-[#121216] border border-zinc-800 rounded-3xl p-6 w-full max-w-md shadow-2xl">
            <h3 className="text-xl font-bold text-white mb-6">Assign New Task</h3>
            <form onSubmit={handleAddTask} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-zinc-500 uppercase tracking-wider mb-2">Task Title</label>
                <input name="title" required className="w-full px-4 py-2.5 bg-[#09090B] border border-zinc-800 rounded-xl text-sm outline-none focus:border-[#E11D48] text-white" />
              </div>
              <div>
                <label className="block text-xs font-bold text-zinc-500 uppercase tracking-wider mb-2">Description</label>
                <textarea name="desc" rows="2" className="w-full px-4 py-2.5 bg-[#09090B] border border-zinc-800 rounded-xl text-sm outline-none focus:border-[#E11D48] text-white"></textarea>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-zinc-500 uppercase tracking-wider mb-2">Assign To</label>
                  <select name="assigneeId" required className="w-full px-4 py-2.5 bg-[#09090B] border border-zinc-800 rounded-xl text-sm outline-none focus:border-[#E11D48] text-white">
                    <option value="all">All Members</option>
                    {profiles.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-500 uppercase tracking-wider mb-2">Deadline</label>
                  <input name="deadline" type="date" required className="w-full px-4 py-2.5 bg-[#09090B] border border-zinc-800 rounded-xl text-sm outline-none focus:border-[#E11D48] text-white" />
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-4 border-t border-zinc-800">
                <button type="button" onClick={() => setShowTaskModal(false)} className="px-4 py-2 rounded-xl text-sm font-bold text-zinc-400 hover:text-white transition">Cancel</button>
                <button type="submit" className="px-6 py-2 rounded-xl bg-[#E11D48] hover:bg-rose-600 text-white font-bold text-sm transition">Dispatch Task</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 2. Upload Link Modal */}
      {showUploadModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-[#121216] border border-[#E11D48]/30 rounded-3xl p-6 w-full max-w-md shadow-2xl">
            <h3 className="text-xl font-bold text-white mb-6 flex items-center gap-2"><UploadCloud className="text-[#E11D48]"/> Share Knowledge</h3>
            <form onSubmit={handleAddUpload} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-zinc-500 uppercase tracking-wider mb-2">Title / Topic</label>
                <input name="title" required className="w-full px-4 py-2.5 bg-[#09090B] border border-zinc-800 rounded-xl text-sm outline-none focus:border-[#E11D48] text-white" />
              </div>
              <div>
                <label className="block text-xs font-bold text-zinc-500 uppercase tracking-wider mb-2">Reference URL (Optional)</label>
                <input name="link" type="url" placeholder="https://" className="w-full px-4 py-2.5 bg-[#09090B] border border-zinc-800 rounded-xl text-sm outline-none focus:border-[#E11D48] text-white" />
              </div>
              <div>
                <label className="block text-xs font-bold text-zinc-500 uppercase tracking-wider mb-2">Description & Insights</label>
                <textarea name="desc" required rows="3" placeholder="What did you learn today?" className="w-full px-4 py-2.5 bg-[#09090B] border border-zinc-800 rounded-xl text-sm outline-none focus:border-[#E11D48] text-white"></textarea>
              </div>
              <div>
                <label className="block text-xs font-bold text-zinc-500 uppercase tracking-wider mb-2">Hashtags (Space separated)</label>
                <input name="hashtags" required placeholder="#AI #Finance #Research" className="w-full px-4 py-2.5 bg-[#09090B] border border-zinc-800 rounded-xl text-sm outline-none focus:border-[#E11D48] text-white" />
              </div>
              <div className="flex justify-end gap-3 pt-4 border-t border-zinc-800">
                <button type="button" onClick={() => setShowUploadModal(false)} className="px-4 py-2 rounded-xl text-sm font-bold text-zinc-400 hover:text-white transition">Cancel</button>
                <button type="submit" className="px-6 py-2 rounded-xl bg-[#E11D48] hover:bg-rose-600 text-white font-bold text-sm transition">Publish & Log</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 3. Milestone Update Modal (Admin) */}
      {showMilestoneModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-[#121216] border border-zinc-800 rounded-3xl p-6 w-full max-w-sm shadow-2xl">
            <h3 className="text-xl font-bold text-white mb-6">Update Milestone Progress</h3>
            <form onSubmit={updateMilestone} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-zinc-500 uppercase tracking-wider mb-2">Overall Project % Completed</label>
                <input name="progress" type="number" min="0" max="100" defaultValue={workspace?.milestoneProgress || 0} required className="w-full px-4 py-2.5 bg-[#09090B] border border-zinc-800 rounded-xl text-sm outline-none focus:border-[#E11D48] text-white" />
              </div>
              <div className="flex justify-end gap-3 pt-4">
                <button type="button" onClick={() => setShowMilestoneModal(false)} className="px-4 py-2 rounded-xl text-sm font-bold text-zinc-400 hover:text-white transition">Cancel</button>
                <button type="submit" className="px-6 py-2 rounded-xl bg-[#E11D48] hover:bg-rose-600 text-white font-bold text-sm transition">Save</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 4. Edit Workspace Vision Modal (Admin) */}
      {showEditWorkspaceModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-[#121216] border border-zinc-800 rounded-3xl p-6 w-full max-w-md shadow-2xl">
            <h3 className="text-xl font-bold text-white mb-6">Edit Workspace Vision</h3>
            <form onSubmit={handleEditWorkspace} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-zinc-500 uppercase tracking-wider mb-2">Startup Name</label>
                <input name="startupName" defaultValue={workspace?.startupName} required className="w-full px-4 py-2.5 bg-[#09090B] border border-zinc-800 rounded-xl text-sm outline-none focus:border-[#E11D48] text-white" />
              </div>
              <div>
                <label className="block text-xs font-bold text-zinc-500 uppercase tracking-wider mb-2">Core Vision / Idea</label>
                <textarea name="idea" defaultValue={workspace?.idea} required rows="4" className="w-full px-4 py-2.5 bg-[#09090B] border border-zinc-800 rounded-xl text-sm outline-none focus:border-[#E11D48] text-white"></textarea>
              </div>
              <div className="flex justify-end gap-3 pt-4 border-t border-zinc-800">
                <button type="button" onClick={() => setShowEditWorkspaceModal(false)} className="px-4 py-2 rounded-xl text-sm font-bold text-zinc-400 hover:text-white transition">Cancel</button>
                <button type="submit" className="px-6 py-2 rounded-xl bg-[#E11D48] hover:bg-rose-600 text-white font-bold text-sm transition">Save Changes</button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}