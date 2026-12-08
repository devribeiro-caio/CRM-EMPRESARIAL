import React from 'react';
export function Badge({children,kind=''}){return <span className={`badge ${kind}`}>{children}</span>;}
