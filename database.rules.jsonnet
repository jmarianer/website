// Firebase Realtime Database security rules shared by crosswords, boobtree, and passthepic.
// Render with: jsonnet database.rules.jsonnet -o database.rules.json

local isBoolean = { ".validate": "newData.isBoolean()" };

local isNumber = { ".validate": "newData.isNumber()" };

local isString(minLen=null, maxLen=null) =
  local minCheck = if minLen != null then " && newData.val().length >= " + minLen else "";
  local maxCheck = if maxLen != null then " && newData.val().length <= " + maxLen else "";
  { ".validate": "newData.isString()" + minCheck + maxCheck };

local boobtreeRules = {
  "$game": {
    ".read": true,
    "id": {
      ".write": "!data.exists()",
      ".validate": "newData.isString() && newData.val() == $game",
    },
    "started": {
      ".write": "newData.isBoolean() && newData.val() == true",
    },
    "players": {
      ".write": true,
      "$index": isString(minLen=1, maxLen=30),
    },
    "archive": {
      "$round": {
        "$player": {
          ".write": "!data.exists()",
        } + isString(maxLen=2000000),
      },
    },
  },
};

{
  "rules": {
    "crosswords": {
      "$puzzle": {
        ".read": true,
        ".write": "newData.exists()",
        ".validate": "newData.hasChildren(['cells'])",
        "cells": {
          "$row": {
            "$col": {
              "solution": isString(maxLen=1),
              "author": isString(maxLen=16),
              "isPencil": isBoolean,
              "wordBoundaryAcross": isBoolean,
              "wordBoundaryDown": isBoolean,
            },
          },
        },
        "presence": {
          "$client": {
            ".validate": "newData.hasChildren(['color'])",
            "color": isString(maxLen=16),
            "row": isNumber,
            "col": isNumber,
            "clueNumber": isNumber,
            "direction": isNumber,
          },
        },
        "sharedCursor": {
          ".validate": "newData.hasChildren(['color', 'row', 'col'])",
          "color": isString(maxLen=16),
          "row": isNumber,
          "col": isNumber,
          "clueNumber": isNumber,
          "direction": isNumber,
        },
        "togetherMode": isBoolean,
      },
    },
    "boobtree": boobtreeRules,
    "passthepic": boobtreeRules,
  },
}
