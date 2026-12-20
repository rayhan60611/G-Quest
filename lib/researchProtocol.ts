// Release gate. Only a reviewed build may supply a protocol and its consent notice.
// No environment variable, route parameter or stored preference can approve one.
export type ResearchProtocol = {
  version: string;
  notice: string;
  features: readonly ("minutes" | "habit")[];
  allowExport: boolean;
};
export const approvedProtocol: ResearchProtocol | null = null;
