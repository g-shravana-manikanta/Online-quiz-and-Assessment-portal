import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiRequest, fetchHealth, getStoredToken, setStoredToken } from "../api";

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [backendInfo, setBackendInfo] = useState({ online: false, phase: null, database: null });

  const checkHealth = useCallback(async () => {
    try {
      const res = await fetchHealth();
      setBackendInfo({
        online: true,
        phase: res?.data?.phase || "api",
        database: res?.data?.database || "connected",
      });
    } catch {
      setBackendInfo({ online: false, phase: null, database: null });
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const res = await apiRequest("/api/auth/me");
      setUser(res.data);
    } catch {
      setStoredToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    checkHealth();
    refreshProfile();
  }, [checkHealth, refreshProfile]);

  const login = async (email, password) => {
    const res = await apiRequest("/api/auth/login", {
      method: "POST",
      body: { email, password },
    });
    setStoredToken(res.data.token);
    setUser(res.data.user);
    return res.data.user;
  };

  const register = async (name, email, password) => {
    const res = await apiRequest("/api/auth/register", {
      method: "POST",
      body: { name, email, password },
    });
    setStoredToken(res.data.token);
    setUser(res.data.user);
    return res.data.user;
  };

  const logout = () => {
    setStoredToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        backendInfo,
        login,
        register,
        logout,
        refreshProfile,
        checkHealth,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
