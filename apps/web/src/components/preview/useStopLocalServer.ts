import { useAtomValue } from "@effect/atom-react";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { DiscoveredLocalServer, EnvironmentId } from "@t3tools/contracts";
import { useGT, useMessages } from "gt-react";
import { useState } from "react";

import { useEnvironment } from "~/state/environments";
import { previewEnvironment } from "~/state/preview";
import { useAtomCommand } from "~/state/use-atom-command";

import { stackedThreadToast, toastManager } from "../ui/toast";

type Server = Pick<DiscoveredLocalServer, "pid" | "port">;

export const serverKey = (server: Server) => `${server.pid}:${server.port}`;

export function useStopLocalServer(environmentId: EnvironmentId) {
  const gt = useGT();
  const m = useMessages();
  const hasPermission = useAtomValue(
    previewEnvironment.stopLocalServer.permissionAtom(environmentId),
  );
  const environment = useEnvironment(environmentId);
  const supportsStop = environment?.serverConfig?.environment.capabilities.localServerStop === true;
  const stopServer = useAtomCommand(previewEnvironment.stopLocalServer, {
    label: "thread server stop",
  });
  const [stoppingKey, setStoppingKey] = useState<string | null>(null);

  const stop = async (server: Server) => {
    if (server.pid === null || stoppingKey !== null) return;
    setStoppingKey(serverKey(server));
    const result = await stopServer({
      environmentId,
      input: { pid: server.pid, port: server.port },
    });
    setStoppingKey(null);
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      const error = squashAtomCommandFailure(result);
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: gt`Could not stop server`,
          description: thrownErrorMessage(error, m) ?? String(error),
        }),
      );
    }
  };
  const canStop = (server: Server) => hasPermission && supportsStop && server.pid !== null;
  return { canStop, stop, stoppingKey };
}
