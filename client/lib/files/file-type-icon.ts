type FileGlyphType =
  | "acrobat"
  | "audio"
  | "code"
  | "compressed"
  | "document"
  | "image"
  | "presentation"
  | "spreadsheet"
  | "video";

export type FileTypeIcon = {
  extension: string;
  type: FileGlyphType;
  color: string;
  foldColor: string;
  glyphColor: string;
  labelColor: string;
  labelTextColor: string;
  labelUppercase: boolean;
  radius: number;
};

type FileIconTemplate = Omit<FileTypeIcon, "extension">;

function createFileIconTemplate(
  type: FileGlyphType,
  color: string,
  foldColor: string,
  labelColor: string,
): FileIconTemplate {
  return {
    type,
    color,
    foldColor,
    glyphColor: "#ffffff",
    labelColor,
    labelTextColor: "#ffffff",
    labelUppercase: true,
    radius: 5,
  };
}

function mapExtensions(extensions: readonly string[], template: FileIconTemplate) {
  return Object.fromEntries(extensions.map((extension) => [extension, template]));
}

const pdfIcon = createFileIconTemplate("acrobat", "#f4515f", "#df3144", "#c92035");
const documentIcon = createFileIconTemplate("document", "#2c75d9", "#1e5db8", "#1856ab");
const spreadsheetIcon = createFileIconTemplate("spreadsheet", "#22a66b", "#158a55", "#137f4d");
const presentationIcon = createFileIconTemplate("presentation", "#ed7a37", "#d96227", "#c94f1d");
const videoIcon = createFileIconTemplate("video", "#8b59df", "#7040ca", "#6534bb");
const audioIcon = createFileIconTemplate("audio", "#d84da9", "#bd348c", "#a9237b");
const imageIcon = createFileIconTemplate("image", "#20ae73", "#12915b", "#0c814d");
const archiveIcon = createFileIconTemplate("compressed", "#c78435", "#ae6821", "#985516");
const codeIcon = createFileIconTemplate("code", "#6877db", "#525fbd", "#424fa6");
const fallbackIcon = createFileIconTemplate("document", "#8a99b4", "#71809d", "#5c6a85");

const fileIconTemplates: Record<string, FileIconTemplate> = {
  pdf: pdfIcon,
  ...mapExtensions(["doc", "docx", "odt"], documentIcon),
  ...mapExtensions(["xls", "xlsx", "csv"], spreadsheetIcon),
  ...mapExtensions(["ppt", "pptx"], presentationIcon),
  ...mapExtensions(["mp4", "mov", "mkv", "webm"], videoIcon),
  ...mapExtensions(["mp3", "wav", "m4a"], audioIcon),
  ...mapExtensions(["png", "jpg", "jpeg", "gif", "webp"], imageIcon),
  ...mapExtensions(["zip", "rar", "7z", "tar", "gz"], archiveIcon),
  ...mapExtensions(["js", "ts", "tsx", "jsx", "json"], codeIcon),
};

export function getFileTypeIcon(fileName: string): FileTypeIcon {
  const extension = fileName.trim().split(".").pop()?.toLowerCase();
  const template = extension ? (fileIconTemplates[extension] ?? fallbackIcon) : fallbackIcon;

  return {
    ...template,
    extension: extension ?? "file",
  };
}
