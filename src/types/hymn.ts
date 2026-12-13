export type Hymn = {
  id: string;
  number: string;
  title: string;
  category: string;
  zema?: string;
  description: string;
  verses: string[];
  author?: string;
};

export type Category = string;
