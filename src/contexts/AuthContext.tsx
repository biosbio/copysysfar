import React, { createContext, useContext, useState, useEffect } from "react";
import { auth, db } from "../lib/firebase";
import { onAuthStateChanged } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";

type UserRole = "admin" | "gerente" | "caixa" | "visualizador";

interface UserContextType {
  uid: string | null;
  email: string | null;
  displayName: string | null;
  role: UserRole;
  lojaId: string | null;
  loading: boolean;
}

const UserContext = createContext<UserContextType | undefined>(undefined);

export const UserProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<UserContextType>({
    uid: null,
    email: null,
    displayName: null,
    role: "visualizador",
    lojaId: null,
    loading: true,
  });

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        // Get user doc from Firestore
        const userRef = doc(db, "users", firebaseUser.uid);
        const unsub = onSnapshot(userRef, (docSnap) => {
          if (docSnap.exists()) {
            setUser({
              uid: firebaseUser.uid,
              email: firebaseUser.email,
              displayName: docSnap.displayName || firebaseUser.displayName,
              role: docSnap.role || "visualizador",
              lojaId: docSnap.lojaId || null,
              loading: false,
            });
          } else {
            // Create user doc if doesn't exist
            // ... would need to create initially
            setUser({
              uid: firebaseUser.uid,
              email: firebaseUser.email,
              displayName: firebaseUser.displayName,
              role: "admin", // default
              lojaId: null,
              loading: false,
            });
          }
        });
        return () => unsub();
      } else {
        setUser({
          uid: null,
          email: null,
          displayName: null,
          role: "visualizador",
          lojaId: null,
          loading: false,
        });
      }
    });
  }, []);

  return (
    <UserContext.Provider value={user}>
      {children}
    </UserContext.Provider>
  );
};

export const useUser = () => {
  const context = useContext(UserContext);
  if (!context) {
    throw new Error("useUser must be used within a UserProvider");
  }
  return context;
};