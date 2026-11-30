/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  Eye,
  EyeOff,
  Lock,
  User,
  ArrowLeft,
  Loader2,
  ShieldCheck,
  Activity,
  Zap,
} from 'lucide-react';
import { useToast } from './Toast';
import { auth } from '../lib/firebase';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
} from 'firebase/auth';
import { BrandWaves } from './BrandWaves';

interface LoginPageProps {
  onBackToLanding: () => void;
  onLoginSuccess: (
    username: string,
    role: 'Staff' | 'Manager'
  ) => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  onBackToLanding,
  onLoginSuccess,
}) => {
  const { toast } = useToast();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!username.trim()) {
      toast.error('Please enter your admin username or email.');
      return;
    }

    if (!password) {
      toast.error('Please enter your admin password.');
      return;
    }

    setIsLoading(true);
    toast.info('Authenticating admin session...');

    const cleanUserLower = username.trim().toLowerCase();

    const isDefaultAdmin =
      cleanUserLower === 'jkm prime digital prints' ||
      cleanUserLower === 'jkmprime' ||
      cleanUserLower === 'admin' ||
      cleanUserLower === 'printxpress602@gmail.com';

    const savedPasswordsRaw = localStorage.getItem(
      'jkm_admin_passwords'
    );

    const savedPasswords = savedPasswordsRaw
      ? JSON.parse(savedPasswordsRaw)
      : {};

    const savedAdminPassword =
      savedPasswords[cleanUserLower] ||
      savedPasswords['admin'] ||
      localStorage.getItem('jkm_admin_custom_password') ||
      'Jkmprime@2027';

    const isValidAdminPassword =
      password === 'Jkmprime@2027' ||
      password === savedAdminPassword;

    let email = username.trim();

    if (!email.includes('@')) {
      email = `${email.toLowerCase().replace(/\s+/g, '')}@jkmprime.com`;
    }

    /*
     * Default administrative credentials
     */
    if (isDefaultAdmin && isValidAdminPassword) {
      const displayName =
        username.trim().toLowerCase() === 'admin'
          ? 'Manager'
          : username.trim();

      const role = 'Manager';

      try {
        await signInWithEmailAndPassword(
          auth,
          email,
          password
        );
      } catch (signInErr: any) {
        if (
          signInErr.code === 'auth/user-not-found' ||
          signInErr.code === 'auth/invalid-credential'
        ) {
          try {
            await createUserWithEmailAndPassword(
              auth,
              email,
              password
            );
          } catch (createErr) {
            console.warn(
              'Background auto-provisioning of default credentials failed:',
              createErr
            );
          }
        }
      }

      toast.success(
        'Admin verified! Redirecting to Workspace...'
      );

      setTimeout(() => {
        onLoginSuccess(displayName, role);
      }, 350);

      return;
    }

    /*
     * Standard Firebase authentication
     */
    try {
      const userCredential =
        await signInWithEmailAndPassword(
          auth,
          email,
          password
        );

      const user = userCredential.user;

      const displayName = user.email
        ? user.email.split('@')[0]
        : 'Manager';

      const role = 'Manager';

      toast.success(
        'Login Successful! Welcome back.'
      );

      setTimeout(() => {
        onLoginSuccess(displayName, role);
      }, 350);
    } catch (err: any) {
      console.warn(
        'Firebase authentication failed for admin user:',
        err.code
      );

      setIsLoading(false);

      let errorMsg =
        'Invalid admin username or password. Please verify and retry.';

      if (
        err.code === 'auth/wrong-password' ||
        err.code === 'auth/invalid-credential'
      ) {
        errorMsg =
          'Incorrect password. Please verify and retry.';
      } else if (err.code === 'auth/invalid-email') {
        errorMsg =
          'Invalid username or email format.';
      } else if (err.code === 'auth/user-not-found') {
        errorMsg =
          'Admin account not found. Please verify your credentials.';
      }

      toast.error(errorMsg);
    }
  };

  const handleForgotPassword = () => {
    toast.info(
      'To reset master credentials, contact the system administrator or consult offline terminal docs.'
    );
  };

  return (
    <div className="min-h-screen bg-[#D8EFF7] text-[#4840A3] flex items-center justify-center p-4 sm:p-6 lg:p-10 relative overflow-hidden selection:bg-[#4840A3] selection:text-white">

      {/* Official Brand Wave Canvas */}
      <BrandWaves variant="backdrop" />

      {/* Top Navigation */}
      <div className="absolute top-5 left-5 right-5 flex items-center justify-between z-20">
        <button
          onClick={onBackToLanding}
          className="flex items-center gap-2 text-[#4840A3] hover:text-[#352E82] bg-white hover:bg-[#F4FAFE] border border-[#9CBBFC]/60 px-4 py-2 rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer group"
        >
          <ArrowLeft className="w-4 h-4 text-[#4840A3] group-hover:-translate-x-0.5 transition-transform" />
          <span>Back to Public Storefront</span>
        </button>

        <div className="hidden sm:flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#4840A3] text-[#D8EFF7] border border-[#352E82] text-[11px] font-mono shadow-sm">
          <span className="w-2 h-2 rounded-full bg-[#F9CD6A]" />
          <span>JKM Admin &amp; POS Portal</span>
        </div>
      </div>

      {/* Main Container */}
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 bg-white border border-[#9CBBFC]/50 rounded-3xl shadow-xl overflow-hidden relative z-10 mt-14 mb-6">

        {/* Left Brand Panel */}
        <div className="hidden lg:flex lg:col-span-5 flex-col justify-between p-8 bg-[#4840A3] text-[#D8EFF7] border-r border-[#352E82] relative">
          <div>
            {/* Brand */}
            <div className="flex items-center gap-3 mb-8">
              <div className="w-12 h-12 rounded-xl bg-white p-1.5 shadow-sm flex items-center justify-center shrink-0">
                <img
                  src="/logo.png"
                  alt="JKM Prime Digital Prints"
                  className="w-full h-full object-contain"
                />
              </div>
              <div>
                <h1 className="font-display font-bold text-white text-base leading-tight">
                  JKM Prime Digital Prints
                </h1>
                <span className="text-[10px] font-mono text-[#F9CD6A] uppercase tracking-wider block font-semibold mt-0.5">
                  Operations &amp; POS Workspace
                </span>
              </div>
            </div>

            {/* Features */}
            <div className="space-y-4 my-8">
              <div className="p-4 rounded-2xl bg-[#352E82]/85 border border-[#9CBBFC]/20 flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-[#F9CD6A]/20 text-[#F9CD6A] flex items-center justify-center shrink-0 mt-0.5">
                  <Activity className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white">
                    Live Order &amp; Production Sync
                  </h4>
                  <p className="text-[11px] text-[#D8EFF7]/85 leading-relaxed mt-1">
                    Manage printing queues, formal receipts, stock deductions, and customer inquiries in one place.
                  </p>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-[#352E82]/85 border border-[#9CBBFC]/20 flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-[#9CBBFC]/20 text-[#F9CD6A] flex items-center justify-center shrink-0 mt-0.5">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white">
                    Month-End Financial Archives
                  </h4>
                  <p className="text-[11px] text-[#D8EFF7]/85 leading-relaxed mt-1">
                    Automated Asia/Manila monthly closing, revenue reports, and partner profit reconciliation.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="pt-6 border-t border-[#9CBBFC]/20 flex items-center justify-between text-[11px] text-[#D8EFF7]/80 font-mono">
            <span>South Signal, Taguig City</span>
            <span className="flex items-center gap-1 text-[#F9CD6A]">
              <Zap className="w-3.5 h-3.5" />
              <span>Cloud Sync</span>
            </span>
          </div>
        </div>

        {/* Login Panel */}
        <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-center bg-white">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            className="w-full max-w-md mx-auto"
          >
            {/* Header */}
            <div className="mb-7">
              <span className="inline-block text-[10px] font-mono font-bold uppercase tracking-widest text-[#4840A3] bg-[#D8EFF7] px-2.5 py-1 rounded-md mb-2">
                Authorized Staff &amp; Management
              </span>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-[#4840A3] tracking-tight">
                Admin Portal Sign In
              </h2>
              <p className="text-xs text-[#4840A3]/75 mt-1.5">
                Sign in to access orders, products, inventory, receipts, and financial reports.
              </p>
            </div>

            <form
              onSubmit={handleSubmit}
              className="space-y-5"
            >
              {/* Username */}
              <div>
                <label className="block text-xs font-bold text-[#4840A3] mb-1.5">
                  Admin Username or Email
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#4840A3]/55">
                    <User className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) =>
                      setUsername(e.target.value)
                    }
                    placeholder="Enter admin username"
                    disabled={isLoading}
                    autoComplete="username"
                    className="w-full bg-[#F4FAFE] border border-[#9CBBFC] rounded-xl pl-10 pr-4 py-3 text-sm text-[#4840A3] placeholder-[#4840A3]/45 focus:outline-none focus:border-[#4840A3] focus:ring-2 focus:ring-[#9CBBFC]/40 transition-all font-medium disabled:opacity-50"
                  />
                </div>
              </div>

              {/* Password */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold text-[#4840A3]">
                    Admin Password
                  </label>
                  <button
                    type="button"
                    onClick={handleForgotPassword}
                    className="text-xs text-[#4840A3] hover:text-[#352E82] font-semibold transition-colors hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>

                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#4840A3]/55">
                    <Lock className="w-4 h-4" />
                  </div>
                  <input
                    type={
                      showPassword
                        ? 'text'
                        : 'password'
                    }
                    value={password}
                    onChange={(e) =>
                      setPassword(e.target.value)
                    }
                    placeholder="••••••••••••"
                    disabled={isLoading}
                    autoComplete="current-password"
                    className="w-full bg-[#F4FAFE] border border-[#9CBBFC] rounded-xl pl-10 pr-10 py-3 text-sm text-[#4840A3] placeholder-[#4840A3]/45 focus:outline-none focus:border-[#4840A3] focus:ring-2 focus:ring-[#9CBBFC]/40 transition-all font-medium disabled:opacity-50"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setShowPassword(!showPassword)
                    }
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-[#4840A3]/55 hover:text-[#4840A3] transition-colors cursor-pointer"
                    aria-label={
                      showPassword
                        ? 'Hide password'
                        : 'Show password'
                    }
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {/* Submit */}
              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full bg-[#4840A3] hover:bg-[#352E82] active:bg-[#2A246A] text-white font-bold py-3.5 rounded-xl text-sm transition-all flex items-center justify-center gap-2 cursor-pointer disabled:bg-[#4840A3]/30 disabled:text-white/70 disabled:cursor-not-allowed shadow-md shadow-[#4840A3]/20"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Authenticating Admin...</span>
                    </>
                  ) : (
                    <span>
                      Enter Admin Workspace
                    </span>
                  )}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      </div>
    </div>
  );
};