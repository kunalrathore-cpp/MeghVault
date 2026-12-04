
import { useRef } from "react";
import { FolderPlus, Upload } from "lucide-react";

type AdminStorageActionsProps = {
  disabled?: boolean;
  onCreateFolder: () => void;
  onUploadFile: (file: File) => void;
  wrapperClassName: string;
  buttonClassName: string;
  inputClassName: string;
};

/** Actions for creating and uploading items in an administrator's storage view. */
export function AdminStorageActions({
  disabled = false,
  onCreateFolder,
  onUploadFile,
  wrapperClassName,
  buttonClassName,
  inputClassName,
}: AdminStorageActionsProps) {
  const uploadInput = useRef<HTMLInputElement>(null);

  return <div className={wrapperClassName} role="group" aria-label="Storage actions">
    <button className={buttonClassName} type="button" onClick={onCreateFolder}>
      <FolderPlus aria-hidden="true" />New folder
    </button>
    <button className={buttonClassName} type="button" disabled={disabled} onClick={() => uploadInput.current?.click()}>
      <Upload aria-hidden="true" />Upload file
    </button>
    <input
      className={inputClassName}
      ref={uploadInput}
      type="file"
      aria-label="Upload file to this user's folder"
      onChange={(event) => {
        const file = event.target.files?.[0];
        if (file) onUploadFile(file);
        event.target.value = "";
      }}
    />
  </div>;
}
