// Root component: immediately.run renders the default export of this file.
// Witan is one app bound at two regions; each region renders its own component, chosen
// here by the region the host reports.
import "./index.css";
import { useRegion } from "@immediately-run/sdk";
import { viewForRegion } from "./lib/regions";
import Channels from "./regions/Channels";
import Room from "./regions/Room";

function App() {
  switch (viewForRegion(useRegion())) {
    case "channels":
      return <Channels />;
    case "room":
      return <Room />;
    case "both":
      return <div className="both"><Channels /><Room /></div>;
  }
}

export default App;
