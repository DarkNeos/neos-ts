export * from "./I18NContext";
export * from "./I18NSelector";

import i18next from "i18next";
import { initReactI18next } from "react-i18next";

import { getLanguage } from "@/infra/language";

/* Import all translation files */
import translationBrazilian from "./Source/Brazilian/translation.json";
import translationChinese from "./Source/Chinese/translation.json";
import translationEnglish from "./Source/English/translation.json";

const resources = {
  cn: {
    Pagination: translationChinese.Pagination,
    Diagnostics: translationChinese.Diagnostics,
    Header: translationChinese.Header,
    Start: translationChinese.Start,
    Match: translationChinese.Match,
    BuildDeck: translationChinese.BuildDeck,
    Filter: translationChinese.Filter,
    CardDetails: translationChinese.CardDetails,
    WaitRoom: translationChinese.WaitRoom,
    CustomRoomContent: translationChinese.CustomRoomContent,
    WatchContent: translationChinese.WatchContent,
    DeckSelect: translationChinese.DeckSelect,
    Chat: translationChinese.Chat,
    MatchModal: translationChinese.MatchModal,
    ReplayModal: translationChinese.ReplayModal,
    Popover: translationChinese.Popover,
    Menu: translationChinese.Menu,
    SelectCardModal: translationChinese.SelectCardModal,
    SystemSettings: translationChinese.SystemSettings,
    DeckResults: translationChinese.DeckResults,
  },
  en: {
    Pagination: translationEnglish.Pagination,
    Diagnostics: translationEnglish.Diagnostics,
    Header: translationEnglish.Header,
    Start: translationEnglish.Start,
    Match: translationEnglish.Match,
    BuildDeck: translationEnglish.BuildDeck,
    Filter: translationEnglish.Filter,
    CardDetails: translationEnglish.CardDetails,
    WaitRoom: translationEnglish.WaitRoom,
    CustomRoomContent: translationEnglish.CustomRoomContent,
    WatchContent: translationEnglish.WatchContent,
    DeckSelect: translationEnglish.DeckSelect,
    Chat: translationEnglish.Chat,
    MatchModal: translationEnglish.MatchModal,
    ReplayModal: translationEnglish.ReplayModal,
    Popover: translationEnglish.Popover,
    Menu: translationEnglish.Menu,
    SelectCardModal: translationEnglish.SelectCardModal,
    SystemSettings: translationEnglish.SystemSettings,
    DeckResults: translationEnglish.DeckResults,
  },
  br: {
    Pagination: translationBrazilian.Pagination,
    Diagnostics: translationBrazilian.Diagnostics,
    Header: translationBrazilian.Header,
    Start: translationBrazilian.Start,
    Match: translationBrazilian.Match,
    BuildDeck: translationBrazilian.BuildDeck,
    Filter: translationBrazilian.Filter,
    CardDetails: translationBrazilian.CardDetails,
    WaitRoom: translationBrazilian.WaitRoom,
    CustomRoomContent: translationBrazilian.CustomRoomContent,
    WatchContent: translationBrazilian.WatchContent,
    DeckSelect: translationBrazilian.DeckSelect,
    Chat: translationBrazilian.Chat,
    MatchModal: translationBrazilian.MatchModal,
    ReplayModal: translationBrazilian.ReplayModal,
    Popover: translationBrazilian.Popover,
    Menu: translationBrazilian.Menu,
    SelectCardModal: translationBrazilian.SelectCardModal,
    SystemSettings: translationBrazilian.SystemSettings,
    DeckResults: translationBrazilian.DeckResults,
  },
};

i18next.use(initReactI18next).init({
  resources,
  lng: getLanguage(),
});

export default i18next;
