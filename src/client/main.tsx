import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { captureMagicLinkSignIn } from "./passkeys";
import "./styles.css";
import { createQueryClient } from "./todoSync";

const queryClient = createQueryClient();

captureMagicLinkSignIn();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
