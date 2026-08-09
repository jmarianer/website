// Firebase Realtime Database security rules shared by crosswords, boobtree, and passthepic.
// Render with: jsonnet database.rules.jsonnet -o database.rules.json

local gameRules = {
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
      "$index": { ".validate": "newData.isString() && newData.val().length >= 1 && newData.val().length <= 30" },
    },
    "archive": {
      "$round": {
        "$player": {
          ".write": "!data.exists()",
          ".validate": "newData.isString() && newData.val().length <= 2000000",
        },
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
              "solution": { ".validate": "newData.isString() && newData.val().length <= 1" },
              "author": { ".validate": "newData.isString() && newData.val().length <= 16" },
              "isPencil": { ".validate": "newData.isBoolean()" },
              "wordBoundaryAcross": { ".validate": "newData.isBoolean()" },
              "wordBoundaryDown": { ".validate": "newData.isBoolean()" },
            },
          },
        },
        "presence": {
          "$client": {
            ".validate": "newData.hasChildren(['color'])",
            "color": { ".validate": "newData.isString() && newData.val().length <= 16" },
            "row": { ".validate": "newData.isNumber()" },
            "col": { ".validate": "newData.isNumber()" },
            "clueNumber": { ".validate": "newData.isNumber()" },
            "direction": { ".validate": "newData.isNumber()" },
          },
        },
        "sharedCursor": {
          ".validate": "newData.hasChildren(['color', 'row', 'col'])",
          "color": { ".validate": "newData.isString() && newData.val().length <= 16" },
          "row": { ".validate": "newData.isNumber()" },
          "col": { ".validate": "newData.isNumber()" },
          "clueNumber": { ".validate": "newData.isNumber()" },
          "direction": { ".validate": "newData.isNumber()" },
        },
        "togetherMode": { ".validate": "newData.isBoolean()" },
      },
    },
    "boobtree": gameRules,
    "passthepic": gameRules,
  },
}
