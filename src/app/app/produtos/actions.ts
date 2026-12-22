"use server";

import { z } from "zod";
import { asMentee, uuid } from "@/lib/mentee-area/action";
import * as db from "@/lib/mentee-area/service";

const link = z.string().trim().max(2000);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable();
const creative = z.object({ title: z.string().max(300), link, validated: z.boolean(), sales: z.number().int().min(0).max(1_000_000_000), test_date: date });

export const listProductsAction = async () =>
  asMentee(async (me) => {
    const [products, creatives] = await Promise.all([db.listProducts(me), db.listCreatives(me)]);
    return { products, creatives };
  });
export const createProductAction = async (input: { name: string; salesPageLink: string; creativeDriveLink: string }) =>
  asMentee((me) => {
    const p = z.object({ name: z.string().max(300), salesPageLink: link, creativeDriveLink: link }).parse(input);
    // Sem os dois links o mentor não consegue analisar o produto: obrigatórios na criação.
    if (!p.salesPageLink || !p.creativeDriveLink) throw new Error("Página de vendas e Drive de criativos são obrigatórios.");
    return db.createProduct(me, p.name, p.salesPageLink, p.creativeDriveLink);
  });
export const renameProductAction = async (id: string, name: string) => asMentee((me) => db.renameProduct(me, uuid.parse(id), z.string().max(300).parse(name)));
export const updateProductLinksAction = async (id: string, salesPage: string, drive: string) =>
  asMentee((me) => db.updateProductLinks(me, uuid.parse(id), link.parse(salesPage) || null, link.parse(drive) || null));
export const deleteProductAction = async (id: string) => asMentee((me) => db.deleteProduct(me, uuid.parse(id)));
export const createCreativeAction = async (productId: string, input: z.input<typeof creative>) =>
  asMentee((me) => db.createCreative(me, uuid.parse(productId), creative.parse(input)));
export const updateCreativeAction = async (id: string, patch: Partial<z.input<typeof creative>>) =>
  asMentee((me) => db.updateCreative(me, uuid.parse(id), creative.partial().parse(patch)));
export const deleteCreativeAction = async (id: string) => asMentee((me) => db.deleteCreative(me, uuid.parse(id)));
