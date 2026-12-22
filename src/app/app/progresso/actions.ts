"use server";

import { z } from "zod";
import { asMentee, uuid } from "@/lib/mentee-area/action";
import * as db from "@/lib/mentee-area/service";

export const listGoalsAction = async () => asMentee((me) => db.listGoals(me));
export const toggleGoalAction = async (id: string, completed: boolean) => asMentee((me) => db.toggleGoal(me, uuid.parse(id), z.boolean().parse(completed)));
