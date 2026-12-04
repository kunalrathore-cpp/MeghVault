import { useParams } from "react-router-dom";
import { MyFiles } from "@/components/files/MyFiles";
import { DirectoryFailure } from "@/components/files/DirectoryFailure";
export default function Files() {
  const { id } = useParams();
  if (id && !/^[a-f\d]{24}$/i.test(id))
    return <DirectoryFailure />;
  return <MyFiles key={id || "root"} directoryId={id || null} />;
}
