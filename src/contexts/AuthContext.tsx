"use client";

import { createContext, useContext, useEffect, useState, useCallback } from "react";
import { onAuthStateChanged, User as FirebaseUser } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";

export interface AppUser {
  uid: string;
  name: string;
  email?: string;
  photoURL?: string | null;
  authProvider?: "google" | "password";
  role: "admin" | "professor" | "secretario";
}

interface AuthContextType {
  user: AppUser | null;
  firebaseUser: FirebaseUser | null;
  loading: boolean;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  firebaseUser: null,
  loading: true,
  refreshUser: async () => {},
});

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<AppUser | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchUserData = useCallback(async (fbUser: FirebaseUser) => {
    try {
      const userDocRef = doc(db, "users", fbUser.uid);
      const userDoc = await getDoc(userDocRef);
      if (userDoc.exists()) {
        const data = userDoc.data();
        if (data.blocked === true) {
          setUser(null);
          return;
        }
        setUser({
          uid: fbUser.uid,
          name: data.name || fbUser.displayName || "Usuário",
          email: typeof data.email === "string" ? data.email : fbUser.email || undefined,
          photoURL:
            typeof data.photoURL === "string" ? data.photoURL : fbUser.photoURL || null,
          authProvider: data.authProvider === "google" ? "google" : "password",
          role: (data.role as "admin" | "professor" | "secretario") || "professor",
        });
      } else {
        setUser(null);
      }
    } catch (error) {
      console.error("Error fetching user data", error);
      setUser(null);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (fbUser) {
        await fetchUserData(fbUser);
      } else {
        setUser(null);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, [fetchUserData]);

  const refreshUser = useCallback(async () => {
    if (auth.currentUser) {
      setFirebaseUser(auth.currentUser);
      await fetchUserData(auth.currentUser);
    } else {
      setFirebaseUser(null);
      setUser(null);
    }
  }, [fetchUserData]);

  return (
    <AuthContext.Provider value={{ user, firebaseUser, loading, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
