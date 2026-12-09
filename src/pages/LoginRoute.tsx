import Login from "./Login";
import { UserProvider } from "../contexts/UserProvider";
import { ToastProvider } from "../contexts/ToastProvider";

export default function LoginRoute() {
  return (
    <ToastProvider>
      <UserProvider>
        <Login />
      </UserProvider>
    </ToastProvider>
  );
}
