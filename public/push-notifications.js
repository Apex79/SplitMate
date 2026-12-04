/* Service-worker companion loaded by the generated Workbox entry. */
// Embed the existing red PNG so the large icon does not need a background network fetch.
const notificationIcon =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAMAAAADACAYAAABS3GwHAAAcTElEQVR42u2de5BURZ7vv7/MPHWqql8igg+UhwgIqKCOjjRqyWPV8QWMFjMwosg6uro3Yve6uzM39t7ZtufGvRHujZiY2bjj+n5xdUZ6VXDUAR0fNWqjogKrwACj8vA1KEI/q+qck/m7f5zqluYlIA1N1e8T0XaAVZyqc77fzN8v85eZhN6HGjIZPXbgQJ7Z1GS7/nJBNquLxc9GQWEcMY+FwyjLbjSIEswYoggJhlAOEADHCIiwEcyBJrUGCmuZaBUcVvr+8Wt31saqLVuoMZezALi3P1uvwAA1ZbOqxxe79PwB1neTHWiKY653zMN9rZOKCAzAOi79dhDxl58JtFKl31QyBaNobUERfaCImhX4RV1UL81c/NoXO5oh29TkqJeMQL0t/AczmaTpZ2eQ46sZmJQy+mgQEFqH0DHYOcelL0dExABRLxpTOHwwwAQwM3NJfERKKU8RPK0ABvKR/YqAl1nRE9E2/dQNuVyhN41wUIW2IJvVXcKfP+OC4zlyczVhbsKokQChGFlEzlkiMJgU4oZAxF7pvmAwiB0zyCilfaMBMILIrbOMh8ioh+Y89epnO2uszxigoQHq9sbY3fdefN7RqZS+TYFu9bTqF1qHwNr4AxMpad2Fb+olwOwAIKG19rRCaN02B74zn7e/+PHzb3zFAN3eAGpshDvsBmjIZExjLhcBwPxpE28m4F+SWp+Qjywsu4jill7JoxUOwA2OiZ0mZVJGo2Dtpwz8fM6i1+/eWXuH3AA7xvoPXTlxrEf4lW/0lIK1CK2zJK29cBB7BWZ2nlY6qTWKkX0xZPzd3N+9vurb5gYHJNCGBqiu7mf+FRNu1VrdYZSq7oyiCCAtwhd6LTwC27QxJnKu3Vr30znPLL1zZ032qgG6kpC7rzg7nabkPSlP/6gziuAcWyLS8piEXjcCs1WKdNoY5EP7aCcXbrr5mXc6DyRB3i8DdMVcD1z8nZMSKX9Ryugz24MwYmn1hcPQGxDYVic8k4/s8iBfnDbv+bc3729esM+ifTmTMZNyueiByybUpzz9mFY0pDOMIiIy8jiEw9gbRGnPGOt4Yz60s+c9t7S5S6v78v59Gp1p6Cn+34MwpDMS8QuHHyIynVEUgTAk5enfP3DZhPpJuVzUkMmYg2KABdmsbszlonsuPfe8pKcXO3BtIbKWIOIX+ogJQKYQWevAtUlPL77n0nPPa8zlogXZrP7m9+6t5QdUI+AemPadk3z2m5WiE4uRlWRX6LPJsW+0do4/LlKxft6itzd3aXi/DcAAoaGBmlYv8YsF3ewbNb4jjKwS8Qt9GMdsqzyji5Fb4SdtfXbMJUU0NvKe5gn2GAK9ksloamx0HXl1fzqhx3dGUSTiF/o6ikh3RlGUTujxHXl1PzU2ulcyGb1fOcCCbFZPyuWi+y+vv6XWN7PagjCSmF84knKCtiCMan0z6/7L62+ZtJd8gPYY91/+3RG+Mf/pGJ5llrIG4cjKBwDWRE4RwmIUnTHv2TfX7y4f2KUHGJvNUkMDlCZ9n6dUMnIOIn7hyOsFQJFz8JRKatL3NTRAjc1maa8hUNdU8rB36udV++ZCifuFcsgHqn1z4bB36ufNbGqyO4dCOzqCGMCiq+qrW5g/MEr1jxzvNVEWhCMAZxQhcm5rHdHwaU83t1N3lLSDuBdks4oA3s780yrPGxBYxyJ+oRw6gsA6rvK8AduZf0oAL8hmVY8eoJQc8MPTzzka1tuoiNKue9mmIBz5ObEigmPuhA6HXL9w2VcNADUCLnZCJqMAMFtzY5Vnqiw7K+IXyikntuxslWeq2JobAXBJ8/GidAbwUCbjU02wJqH10NBaByIJf4Qy6gPYeVqrwNoN3JYYPTeXKxIA9XImowlgUxtdVZUwQwNrrYhfKL8+gFRgra1KmKGmNrqKAH45k9Hqi4EDGQAsux8AxKU9qgShDD0ABohjrQNfDBzIBAAPTz+nPyLvA6WozjKzTHwJZRkFxbPD5By3wITDr1+4bKsCALaJKVUJU2edsyJ+oWx7AICsc7YqYerYJqYA3eP8fAkBEv4IFREGxaXRfAkAKAYI4AmBcwSW5Fco9ziIVOAcATyBAaKHp58/EpFbQYpSpU1LJQQSytsCRMSO8zBqvCJnz/KNSrl4P0YRv1D2UZBjdr5RKXL2LOWYximKN62WeyNURh/ApdIIGqcIGCXKFyrOA3G4M0qBMTJyDJn9FSonCCIVxceyjFQM+HJHhArtBXwFYLCVZY9CJXUA8YQYAAxWchqjUKk5gCIklIhfqGgTyG0QKhkxgCAGEAQxgCCIAQRBDCAIYgBBEAMIghhAEMQAgiAGEAQxgCCIAQRBDCAIRzwVdfIjKQWS3b/2DceINwoRA5SJ+glBRztcFIEIEBfs6T4BzIDxfZhkCuycGODI1z7BhgHGzJiFo04cChsFiF0g9IDjexUV8tjw6ov4ct1qJKprytoEpgLUDygFZy1OnnQJjh09ToS+D4y9+los/fUdWPfsk0hU1yI+NEgMcGQ1aOzAlqFKBgja28DWIih0gpTk/3u+bwyT8HHe3/4EX655H9s3fQTjJ8syJzBl/BRh/CR0wgcRQSUS0IkESCuQ1mKAvacBiIIi/HQ1Bk+8CF+uXwMvlQKXYSdQlgZQWiPfsh3jZ8zCuJlzUSx0QikFk0ojDAIR/76YQMXZcL+TR0BpXbY7Z5Z9D5CorgESHrTWcM7FQxw7dPVCnPjuKX+iMh8sKPscAMzgKIJj3mXkR3uJuL+vZB8Q4KKoR8NQSVTGKFDXz06JXscXn8dDfJU8JMqMZF0/KM+rSBOYSnzgyhgUWrdjyT/9DQqtLVDGVGYLSAQXBrjkjn/HgFNPR1iBo2OVZ4AdiIIiomIByla2ASo5F6poAxDpeEhU64o1ADld0QMAFW2A+LDAHX4qNAeoZGRAXBADCIIYQBDEAIIgBhAEMYAgiAEEQQwgCGIAQShLjNyCA6SvVZBy938EMUAv6l5rcBT1vZ0SiKC06V4DIYgBeoViawv8mlpoY/pOg0sAO0axZRtMKgXSRkwgBuiFKMM5jJv91xhx8ZVQnheXER/uUKgU+hCAzW++hhX/716E+U5oY2TJpxjg4IU9xdYWfPeWf8Tp18yBdVHc7PaF5ZRdn4Edxk6fhdpBg/GHn/092MijFQMcpNg6KhTQb8jJGHX59xEWC3Gc3QeXUUbFIk48ZyIGnTMBm994FYmq6rLf2lAM0Ov6J3AUIdV/AEwqjajQCVJ9dxEJAag+7gRwFMn2j2KAgxBiM0P7PrZv+AAdX3yOqmOORdjZ0efWzjIY2hjYKMQXq/4T2k9KIiwGOCgOgDIG+W1b8fa9/4YLf/I/4VfV9NmP++78uypiU1sxwKH0gHNIVNfgo1eWoO2zj3HKxVeW9sqMR18Ob8tfyoOZsfG1l/DxW6/Bk9hfDNAbJvDSVdi6bg22rFrZtzbUKn0WpQ28dFqGP8UAvWcCk0rBpNN9NlyTll8M0OsmEMoHqQYVxACCIAYQBDGAIIgBBEEMIAiVgAyD7idUOnb1kMAo2+NJxQBHoviVQlQsICoUeve0+dJp7aQUElXVcVWnzO6KAQ63+MPODhw15GQMn3JZdy1QrxQDMUNpg68+Wo8P/vBcd0GelDiIAQ6b+IOOdgypvwgX/rf/hUTq0JVCDLvoErzc+I+wYVi5B3mIAQ5r0A9nLZK1dTjnb26Dl0qh2NF2SNYDsHMYNP5cjJ7+Qyx/+C74dUeBreQEBxMZBdqHpNcWCuh38gjUHH8iwkInlOd1H63U2z/sHE4467sVe4qj9ACHG2aQMShs34aoWACRAjt3SA6QZmtBSqFz6xdxyy9LHMUAh17/DOP72PbRenzw/DMYfWUWURTEB8z18nV9PwVrQ6x68jGJ/8UAh9EEzsFLVWHZfb9C0NGGk6dcBmX018uxeqPXURpfffYJlj9yN77806p4oYuUYosBDl+2FIc+y+79FVY98egOMXmvOABECoXW7YiKBdneRAzQR3IBUvBr6hDmO8GdvR2OxHMBIn4xQF9yAdjZeITmEJlOxC8G6JO9gVAmka3cAkEMIAhiAEEQAwiCGEAQxACCIAYQBDGAIIgBBEEMIAhlhpRC7AZS6uudGIgA5w76gvR4SWVpawmig7/UkSi+xg4Vq7LFihhgH0QJBB3tcdFbafWXSaVgEj7cQRBplyiD9rb4hBkiMDMS6SqQNgdFpKQ1XBQhaGsFKdVt3kRVdfxnKbATA+zcWiqlEeY7wM7hxHPqMbj+IqT69cdXH67H+sUL0frpZvg1dSClD0ikVGqRg44OAMCwiy7GkPpJUJ6HT5e/hQ9eeAZBewsS1bWl1todsIGLLdvh1x6F066Zg+PGnY0w34mP33odm5pfQZjvRKK6Ju7V5MmLAZTWYGuRb9+G/sNPxZlzb8HQ86d0lzsPnTgZIy+dhvebHsHa555C2NkRC2hfRUoEpRSiYhFRoRPHnn4Wxv/oxzjp3PO7XzLsgqkYeek0rHj0Xmx6/RUoY2BS6X0Ovbp2qws7OwBmnDz5exj3oxvRf9iI7teMmHoFPl+1HO8+eCc+ffdNmGQKJpmEC8UAFdvqkyIUW7cjPeBYnPGDuRgzYxb8qhoEhc7u+J/ZIXX0MTjv1p/glL+6Asvn34PNS3MgpeGl03DO7bE8uisUKbS1ouaEE3HGrH/CiIuvgvESCAod3UsqmYFjRo7B1MZfYmPzy1gx/x58uXbVPoVeSuuSufI49rTxGH/dzTjxOxPBYBTzHaXF+wwwcOzYM3HJv/471i9ehPcefxgtmzfAJJOHZIG/GKCPiZ+tQ5jPY/jUy3H2vP+CuhMGIwqLCPId8QL0rpdCwUYhbFBE/xGjMfXnv8TG11/CikfvxRd/eh+JdDWU5/VIYrtDkbYW+FW1OGPWPJw28zqk645GGBQQFDp6HLZNAMJCPu5x6idh0NkT8Kdn/gOr/mM+2v/yGRLVtaXYfcdrxKFYfvs21J04GKfPnIuR35sObbzYwCVz7EhY6ASIcOplV2PIxEl47/GHserJx2DDQAxQUeJ3DsoYTPrZHRh05nfh2KGYb4dSuof4e4QYWn8t0omTMeiceqxZ9DjeX/AIOrd+gUR1Tfd741DEYejEyThz7q3oP2wEoijoNtfuTprvTsBL5jj96msxLDMVKx+9H+uffxo2H/TYJzRob4VJpXH6zOtxxqwbkD6qP8KgAFsI97hpV7cx8x3wqqpx7k3/FYPPn4RUv/5wNqzInqAiewB2Dol0FU4487txa0kEpb/5Vuws0jOy12NY5mKsfOz+OIntaAcADDh1LMZfexMGT7ioOxRRSu3WXLteQ3eLNNXvGEz8u/+OUy6+Eivm342PlzXH5tUGQyZOwvg5N+OYU05FFIXxNbTepx3ruvKeIOrAsWPGw9kIzoYVue9QxeYAzIyw0LlHweyY4O78mh1Fmj5mAM7/+/+BERdfifeaHsbAMeMwZvoPYTx/j6FI6QN8neAS7dL6Kq3j0CssYuDoM3Dx//41PnjpOXz40mKMuHQahp0/BQ4c9ypK7fYazK57B2si6ilwIhDp+B7s/P/EABUSDe1G/OxcvC15Mt4Al3eInXcr0jCE5SIGjhmHqQ2/iEOgsLhLnN/jGtZCJxLQ2gMAOHaICvmvJ+B2DL1KIgURTpl8GU6ZfFmpF+rsTrR3ay7nYFJpqNJ4VhQFcFG4y2ciVdnFADIPsJNovFQVmB3WLlmEDbkXcNo112LQWeftm0hLliGldiv+bnOlqtC5fStWPnofCi3bcOacm3HUScNikXbtAr3b0KvzG4XL1kIlEvC0h60frcfyR+5C/xGnYuyM2UikqkohH0AkVTBigBKu1CJ72sNfVq/EOw/+Gp8ufxMEwqfL38SwC/8K46/9cSzSsNSS6n1vSZkZYIdEsgpRUMTq3y3Ae799EG2ffwoA+GTZUoyeNhNjvj8bqdp+CIqdcYXELqGX2mteQ0SxubZ9iXea5mPts08gaG/DhtwL+OiV53HW9bdg6MTJcOwQFvJQO5lZDFB2Az70jckwiOCXRLPsNw9g7TNPwIYh/Jq67tf8+Q/PYvNbr2LsjB9h7DXXwk9XIyjmS1sYqr32Ks45eMkUFCl8/M5SvPvgndiyeiVMMgW/Nr6GjQIsf+QufPjSYoy/7mYMn3IZiNQeQ6/dxfmJZBrORfjTs09gxWP3of2zT5CoqoZfWwcC0LLpI7x4+z9g6IVTcdb1t6Df4JMRhUW4KNp7cl7mBtEzRp10exkG93BhgKqBx2PoxMmwUc+hQWYGSuGO0grrFi/CH+/4GTa/+Sq8VBomkYjNUUpSTSoFjiw+XvYaNjfnkKiuQf/ho2A8HzYo7lakzloo4yHhJ7F98wa88et/xbsP/t94yLSmFqqrJqdkIi+VRrGtBR/lXsCWVctRc9wg1A0aDNIKNgxAitBjG8Yuc/kpGC+BT959A6/+nwasXvhbuDCMd5RjABzPJmsvAZ1I4Mt1q/Hhy4vhohADTj0NiVQVbBSUdr6jHo2D8RLY9MYf8fFbr8NLpcryhBp6+Mr6MvxWBBeFSNUdjavuegyJqmpExWKpMMzBJJLQ2uDTlcuw/JG78dmKZTB+Esbfy6xrqaQhLOThggAnnH0exs+5Cceffjass4iK+TiuZgaUQsJPId/yFVY9+RusWfRbFNta4VfXdM9D7LHHIoWwox1kNE6ZejnO+OENqBs0BFFYhI2i7uI5bTwYL4FtG/+MlY89gA9fWQIww6uq3msJRXehXHsb+p9yKsbN/mucPOmSONnPd8QFgF2m9JN47rYb8Zf3l8NLV5VlEV15GqD0oIO2Voy4dBou+IfbY+GU2tD2L/+CFfPvwfolT8NZi0R19X7U3cRxc9DRBmUMhk+9HONm34i640/s/vcdW6z7/UK89/jD2L7pQySqa+MzvvaxmrSrYrTY1orU0f0xZvosjPn+bPjp6u5rFNq24/2m+VjzuyYUW1vgV9fGZRX7UZ8U5vNwUYiTJlyIs+f+LfoPH9Vjw+uVCx7E2/f+W1nvT1q2BugSUtjRjuPGn4NRl30fybp+2Lbhz1j15GNo/WQTkrV1e22R90WkhdYWVB97PMbOmI3+I0ej2NaK9UsWYVNzDl4qBeOnSr3K/t/meC4gQrG1BceeNh6jr5qJqgHHou3zT7B64W+xdd3quEJ1P8y1y3cgig1UU4cx03+A48adjahQxIcv/R4f/fEFGD9Z3kPh5WyAbhN0xmXOpDVcGMaVkP7Bqe9XWiMKAkT5zu6aICKC11Vy/G3j5u7WuhM2DKGMgYtCaM+Hl0ofsLl2FxaFHe3xdyjlJnEeUd5F02U/DMrOwUtXobvsMh2v8HIHaQVWnOwa+HVHAe7rY1MP2govZjhrS+XL6VKOQYBjOBsdnEuUjmLy647qUdlaCQtnKmIeoMeD7I1VgcxfC57L4DtUEDIdKFQ0YgBBDCAIYgBBEAMIghhAEMQAgiAGEAQxgCCIAQRBDCAIYgBBEAMIghhAEI58A5DcA6FCIQDKMQIxgVCJ4neMQAHYpJUq7SAvCOUPA6zjbXI2KQKKckuECu0FigqEdUZRaYsxQaiELoCdUQQQ1ikG1koOIFRiDsDAWqWIV7r4PCzxgVAh6idyzFDEKxUr/W4xcnkV75ctibBQ9gGQIlLFyOVZ6XfVdQtfW8/EGzxFAIsBhHKXP9hTBCbecN3C19bHsgctTSjFIEmEhXIPf9gllGKAlhLApVIIWsIAMUPyAKG8OwAGxfv30RKgVAtEOnixI4hatFJaJsSE8o1+wFop3RFELaSDFwFALchm9fULl21l8ItJo5nAVm6VUJbRD9gmjWYGv3j9wmVbF2SzWg3YsoUAQJN6HGAJg4SyDn8ApljrwIAtW4gAEAN4KJPxqSZYk9B6aGitk2MEhTJTv/O0VoG1G7gtMXpuLlekUg7At2cy+oZcrgDCXQmtwAQZDRLKS/8El9AKINx1Qy5XuD2T0egeBcrlHAAiHd3XEUYdOj7kVpJhoWz0r0npjjDqIB3dB4BKmo9HgRoBtyCbVaVk+Jcpo8lJcZxQJjhmlzKaGPzLUvKrGhFHOTsmvMQAFl1VX93C/IFRqn/kuNskgnCk6t8oQuTc1jqi4dOebm7vOsRnZ3FzUzarpj/d3MZM/5w0WjGkFxCO8NgH7JJGK2b65+lPN7c1ZbM9at52GfJckM3qVWOa+OR36l9OefrCjjCyikjLrRSOwNDHVnlG50P7xw/Pbp40dnWWZjY19Zjn2kXYY1avpsYc3FUjTnidiH5MRNoBRJD5AeFIavnBRilmcBA6+73b7v1k65jVqym30+DOLvF9KSHW8559c30h4tvSntaQ2WHhyLOATXtaFyK+bd6zb65fkM3qrsR3R/bYqr+cyZhJuVz04BX1j9X6ZlZbEEYEMnJjhSMg7o9qEp5pLUa/ueGZ5tldWt7da2kvXQihoYGaVi/xiwXd7Bs1XvIB4UiJ+4uRW+EnbX12zCVFNDYy7WFea69xfQOgGgH3wLTvnOSz36wUnViMrCUxgdAXW35m6xutneOPi1Ssn7fo7c1dGt7Te/Y6xt+dDyx6e3NHEGaZ0eZppR1LTiD0vZbf00ozo60jCLPzFr29eU9x/z4bAABmNjXZhkzG3LT4rTcKob1UgVqTRmsGR3Lbhb4S8yeN1grUWgjtpTctfuuNhkzG7Dzkud8h0O6S4gcum1Cf8vRjWtGQzjCKiCQxFg5r2BOlPWOs44350M6e99zS5r0lvfvdA3QxKZeLGjIZM++5pc35fOGCwLnlNb5nAI5kFZlw6Ft9MMBRje+ZwLnl+XzhgnnPLW1u2A/x75cBAKAxl4sWZLN63vNvb+6whfM7A/tolecZRSCWvEA4hMmuIlCV55nOwD7aYQvnz3u+FPPvh/j3KwTakYYGqMbGOLmYf8WEW7VWdxilqjujKAJIy6yx0Iutvk0bYyLn2q11P53zzNI7d9bk/nBAw5m5HJgBGpvN6tkLl7x15cjBT4N5VNozpzgwWccWRFI+IRw04TOz87RSaWNUYN2LIeOa659pfm5BNqsXrF6NSbkDC8O/tUAbMhnT1e3MnzbxZgL+Jan1CfnIwrKLiEmBpKRaOCDlOyZ2mpRJGY2CtZ8y8PM5i16/e2ftHSjfekIrt3Gja2iAeiUHjFu7+e3vDRn0EGlEmuj0pDFVAMg6ZwGw9ArCPoU58WIsTmitk8YoZmwL2f0in7fX3fDc0tfiKgWoxoc3fuu886CKcUE2q7vGXufPuOB4jtxcTZibMGokQChGFpFzlgiMuGcgiCFE8wwGsWMGGaW0b+IVuUHk1lnGQ2TUQ3OeevWznTV2MKBecDA1ZbOq60M+mMkkTT87gxxfzcCklNFHg4DQOoSOwc65rmFUIiKW0uuybt0pjue5JD4ipZSnCJ5WAAP5yH5FwMus6Ilom37qhlyu0CX8bFOTo4M85E69+GV7GAEAFlx6/gDru8kONMUx1zvm4b7WSUUEBmAdl347mVgoMwiAVqr0m0pndDGK1hYU0QeKqFmBX9RF9dLMxa99sWNU0RvC73UD7HiNhkxGjx04kHuYIZvVxeJno6AwjpjHwmGUZTcaRAlmDFGEhJigfMTvGAERNoI50KTWQGEtE62Cw0rfP37tztpYtWULNeZyce7Yi/x/zPpcxXkVC2QAAAAASUVORK5CYII='

const reminder = {
  body: 'You have an unpaid share. Open SplitMate to review it.',
  icon: notificationIcon,
  badge: '/icon-192.png',
  tag: 'splitmate-unpaid-share',
  data: { type: 'splitmate-reminder' },
}

const validEntityId = (value) =>
  typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)

self.addEventListener('push', (event) => {
  let payload
  try {
    payload = event.data?.json()
  } catch {
    return
  }

  if (payload?.type === 'expense-created' && validEntityId(payload.expenseId)) {
    event.waitUntil(
      self.registration.showNotification('New expense in SplitMate', {
        body: 'An expense was added to your group. Open SplitMate to review it.',
        icon: notificationIcon,
        badge: '/icon-192.png',
        tag: `splitmate-expense-${payload.expenseId}`,
        data: { type: 'splitmate-new-expense', expenseId: payload.expenseId },
      }),
    )
  } else if (payload?.type === 'payment-submitted' && validEntityId(payload.paymentId)) {
    event.waitUntil(
      self.registration.showNotification('Payment needs your review', {
        body: 'Someone marked a payment as paid. Open SplitMate to review it.',
        icon: notificationIcon,
        badge: '/icon-192.png',
        tag: `splitmate-review-${payload.paymentId}`,
        data: { type: 'splitmate-payment-review', paymentId: payload.paymentId },
      }),
    )
  } else if (payload?.type === 'unpaid-share' || !event.data) {
    event.waitUntil(self.registration.showNotification('SplitMate reminder', reminder))
  }
})

self.addEventListener('notificationclick', (event) => {
  const kind = event.notification.data?.type
  if (
    ![
      'splitmate-reminder',
      'splitmate-new-expense',
      'splitmate-payment-review',
      'splitmate-demo-test',
      'splitmate-app-test',
    ].includes(kind)
  )
    return
  event.notification.close()
  const path =
    kind === 'splitmate-demo-test'
      ? '/demo/settings'
      : kind === 'splitmate-app-test'
        ? '/app/settings'
        : kind === 'splitmate-new-expense' && validEntityId(event.notification.data?.expenseId)
          ? `/app/expenses/${event.notification.data.expenseId}`
          : kind === 'splitmate-payment-review' && validEntityId(event.notification.data?.paymentId)
            ? `/app/payments/${event.notification.data.paymentId}`
            : '/app'
  const target = new URL(path, self.location.origin)
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const existing = windows.find((client) => new URL(client.url).href === target.href)
      if (existing) await existing.focus()
      else await self.clients.openWindow(target.href)
    })(),
  )
})

self.addEventListener('message', (event) => {
  if (event.data?.type !== 'SPLITMATE_LOCAL_PUSH_TEST' || !event.ports[0] || !event.source?.url)
    return
  const source = new URL(event.source.url)
  const testRoute = source.pathname
  if (
    source.origin !== self.location.origin ||
    !['/demo/settings', '/app/settings'].includes(testRoute)
  )
    return
  const port = event.ports[0]
  event.waitUntil(
    self.registration
      .showNotification('SplitMate local test', {
        body: 'This device can display notifications. No remote push was sent.',
        icon: notificationIcon,
        tag: 'splitmate-local-test',
        data: {
          type: testRoute === '/demo/settings' ? 'splitmate-demo-test' : 'splitmate-app-test',
        },
      })
      .then(
        () => port.postMessage({ ok: true }),
        () => port.postMessage({ ok: false }),
      ),
  )
})
