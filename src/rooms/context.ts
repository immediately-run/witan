import { createContext, useContext, useSyncExternalStore } from "react";
import { unsupportedRooms, type InboxState, type Rooms } from "./port";

/** The platform's channels. Once the SDK has them (IR-340), its adapter is the default here. */
export const RoomsContext = createContext<Rooms>(unsupportedRooms);

export const useRooms = (): Rooms => useContext(RoomsContext);

/** Where the reader is, kept up to date. */
export function useInbox(): InboxState {
  const rooms = useRooms();
  return useSyncExternalStore((listener) => rooms.onState(listener), () => rooms.state());
}
