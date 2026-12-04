import { useParams } from "react-router-dom";
import { MyFiles } from "@/components/files/MyFiles";
export default function Files() {
  const { id } = useParams();
  if (id && !/^[a-f\d]{24}$/i.test(id))
    return <p role="alert">Folder not found.</p>;
  return <MyFiles key={id || "root"} directoryId={id || null} />;
}
