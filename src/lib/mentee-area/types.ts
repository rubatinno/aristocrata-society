export interface Note { id: string; title: string; content: string; updated_at: string }
export interface Goal { id: string; title: string; kind: "tarefa" | "meta"; is_completed: boolean; position: number }
export interface Product { id: string; name: string; sales_page_link: string | null; creative_drive_link: string | null; created_at: string }
export interface Creative { id: string; product_id: string; title: string; link: string; validated: boolean; sales: number; test_date: string | null; created_at: string }
export interface Material { id: string; title: string; file_url: string }
export interface Lesson {
  id: string; title: string; video_url: string | null; duration_label: string | null;
  completed: boolean; bookmarked: boolean; materials: Material[]; locked: boolean; unlocksAt: string | null;
}
export interface CourseModule { id: string; title: string; description: string | null; cover_image_url: string | null; lessons: Lesson[]; locked: boolean; unlocksAt: string | null }
