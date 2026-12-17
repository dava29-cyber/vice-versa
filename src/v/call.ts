/** In the shared talk, a message calls V when it has "@V" as a word (any case): "@V ideas?", "so @v what now". */
export const calledV = (text: string) => /(^|\s)@v\b/i.test(text);
