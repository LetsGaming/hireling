import type { AbilityRuleView, Command, PublicDefinition } from "@hireling/shared";
import { inject, type InjectionKey } from "vue";
import { tableApi } from "../api";
import { useSession } from "../session";
import type { Label } from "../store";

/** Where the parts of a sheet read from and write to: the running table, or a character not yet added. */
export interface SheetWriter {
  readonly definition: PublicDefinition | null;
  readonly online: boolean;
  /** Tells apart what was typed for one sheet from what was typed for another. */
  readonly key: string;
  send(command: Command, label: Label): boolean;
  sendAll(commands: Command[], label: Label): void;
  abilityRule(character: string, ability: string): AbilityRuleView | undefined;
  portrait(character: string, file: File): Promise<unknown>;
  removePortrait(character: string): Promise<unknown>;
}

export const SHEET_WRITER: InjectionKey<SheetWriter> = Symbol("sheet writer");

function atTable(): SheetWriter {
  const store = useSession();
  return {
    get definition() {
      return store.definition;
    },
    get online() {
      return store.online;
    },
    get key() {
      return store.view?.me.seat ?? "";
    },
    send: (command, label) => store.send(command, label),
    sendAll: (commands, label) => void store.sendAll(commands, label),
    abilityRule: (character, ability) =>
      store.view?.abilityRules.find((rule) => rule.character === character && rule.ability === ability),
    portrait: (character, file) => tableApi.portrait(character, file),
    removePortrait: (character) => tableApi.removePortrait(character),
  };
}

/** The writer of the screen around, or the running table. */
export const useSheetWriter = (): SheetWriter => inject(SHEET_WRITER, atTable, true);
