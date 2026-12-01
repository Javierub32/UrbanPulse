export async function commitIncidentDraft({ saveFields, saveAssignment, fieldsSaved }: {
  saveFields?: () => Promise<boolean>;
  saveAssignment?: () => Promise<boolean>;
  fieldsSaved: () => void;
}): Promise<boolean> {
  if (saveFields) {
    if (!await saveFields()) return false;
    fieldsSaved();
  }
  if (saveAssignment && !await saveAssignment()) return false;
  return true;
}
