"use server";

import { z } from "zod";
import { asMentee, uuid } from "@/lib/mentee-area/action";
import * as db from "@/lib/mentee-area/service";
import { uploadNoteImage } from "@/lib/mentee-area/storage";

export const listNotesAction = async () => asMentee((me) => db.listNotes(me));
export const createNoteAction = async () => asMentee((me) => db.createNote(me));
export const updateNoteAction = async (id: string, title: string, content: string) =>
  asMentee((me) => db.updateNote(me, uuid.parse(id), z.string().max(500).parse(title), z.string().max(2_000_000).parse(content)));
export const deleteNoteAction = async (id: string) => asMentee((me) => db.deleteNote(me, uuid.parse(id)));
export const uploadNoteImageAction = async (form: FormData) =>
  asMentee((me) => uploadNoteImage(me, z.instanceof(File).parse(form.get("file"))));
