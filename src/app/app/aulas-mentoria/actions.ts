"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { asMentee, uuid } from "@/lib/mentee-area/action";
import { setLessonProgress } from "@/lib/mentee-area/service";

export const setLessonProgressAction = async (lessonId: string, field: "completed" | "bookmarked", value: boolean) =>
  asMentee(async (me) => {
    await setLessonProgress(me, uuid.parse(lessonId), z.enum(["completed", "bookmarked"]).parse(field), z.boolean().parse(value));
    revalidatePath("/app/aulas-mentoria", "layout");
  });
