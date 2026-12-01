import { redirect } from "next/navigation";

// Merged into the project repository: tasks are added and managed inside each project.
export default function TaskAssignerRedirect() {
  redirect("/admin");
}