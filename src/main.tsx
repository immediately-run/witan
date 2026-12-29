import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import { RoomsContext } from "./rooms/context.ts";
import { seededDemoRooms } from "./rooms/demoRooms.ts";

// Local development, with channels that live in memory. immediately.run renders the default
// export of src/App.tsx directly and never loads this file.
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RoomsContext value={seededDemoRooms().rooms}>
      <App />
    </RoomsContext>
  </StrictMode>,
);
