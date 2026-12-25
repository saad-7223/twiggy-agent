import { withUser } from "@/lib/api";
import { previewOrder } from "@/lib/commerce";

export const POST = (req: Request) => withUser(req, previewOrder);
