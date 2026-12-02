export async function exportBotsKnowledge(title: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/markdown;charset=utf-8" }));
  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = `${title.replace(/[^\p{L}\p{N} -]/gu, "").slice(0, 80) || "song-research"}.md`;
    link.click();
  } finally {
    URL.revokeObjectURL(url);
  }
}
