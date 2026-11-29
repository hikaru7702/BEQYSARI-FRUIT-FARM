import { z } from "zod";
import { fail, guarded, guardedRequest, ok } from "@/lib/api";
import { createProduct, deleteProduct, listProducts, updateProduct } from "@/lib/services";
import { CATEGORIES } from "@/lib/categories";

const schema = z.object({
  sku: z.string().min(2),
  name: z.string().min(2),
  category: z.enum(CATEGORIES),
  description: z.string().optional(),
  variantName: z.string().min(2),
  unit: z.string().min(1),
  basePrice: z.number().positive(),
});

const updateSchema = schema.extend({ id: z.string().min(1) });
const deleteSchema = z.object({ id: z.string().min(1) });

export async function GET() {
  return guarded(["PUBLIC", "CASHIER", "ADMIN", "MANAGER", "ACCOUNTANT"], () => ok({ products: listProducts() }));
}

export async function POST(request: Request) {
  return guardedRequest(["ADMIN", "MANAGER"], request, async (role, req) => {
    try {
      const body = schema.parse(await req.json());
      return ok(createProduct({ ...body, actorId: role === "MANAGER" ? "usr-manajer" : "usr-admin" }), 201);
    } catch (error) {
      if (error instanceof z.ZodError) return ok({ error: error.flatten() }, 400);
      return fail(error);
    }
  });
}

export async function PUT(request: Request) {
  return guardedRequest(["ADMIN", "MANAGER"], request, async (role, req) => {
    try {
      const body = updateSchema.parse(await req.json());
      return ok(updateProduct({ ...body, actorId: role === "MANAGER" ? "usr-manajer" : "usr-admin" }));
    } catch (error) {
      if (error instanceof z.ZodError) return ok({ error: error.flatten() }, 400);
      return fail(error);
    }
  });
}

export async function DELETE(request: Request) {
  return guardedRequest(["ADMIN", "MANAGER"], request, async (role, req) => {
    try {
      const body = deleteSchema.parse(await req.json());
      return ok(deleteProduct(body.id, role === "MANAGER" ? "usr-manajer" : "usr-admin"));
    } catch (error) {
      if (error instanceof z.ZodError) return ok({ error: error.flatten() }, 400);
      return fail(error);
    }
  });
}
