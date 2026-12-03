export function routerRequired(raw: string | undefined): boolean;
export function selectedIngress(
  payload: unknown,
  headers: { get(name: string): string | null },
  options: {
    secret?: string;
    owner: "fly" | "cloudflare";
    page?: string;
    required: boolean;
  },
  now?: number
): Promise<unknown>;
