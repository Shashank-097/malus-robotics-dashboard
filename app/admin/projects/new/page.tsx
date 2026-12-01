import { redirect } from "next/navigation";

// Projects are now created from the library, without assignees.
export default function NewProjectRedirect() {
  redirect("/admin?new=1");
}